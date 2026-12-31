import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {load} from 'js-yaml';
import config from '../sequoia.json' with {type: 'json'};
import {checkDryRun, confirmPublication} from './check-sequoia-publish.js';
import {cliEnvironment, currentRelease, previewPublication, publishSite} from './publish-site.js';
import {readFrontMatter} from './front-matter.js';
import {inspectPublication, stateFile, checkRemote} from './sequoia-state.js';

const pds = 'https://pds.example';
const authority = config.publicationUri.split('/').slice(0, 3).join('/');
const atUri = authority + '/site.standard.document/one';
const newUri = authority + '/site.standard.document/two';
const social = {uri: authority + '/app.bsky.feed.post/abc123', cid: 'bafyreitest'};
const account = {did: authority.slice(5), handle: 'test.invalid', handleIsCorrect: true};
const first = 'src/posts/first.md';
const second = 'src/posts/second.md';
const existing = {uri: atUri, value: {site: config.publicationUri, path: '/blog/first'}};
const hash = text => createHash('sha256').update(text).digest('hex');
const unchanged = '◆  All posts are up to date. Nothing to publish.';
const dry = `│  1 posts to publish:
│    + Second (new post) [bsky: will post]
│   ${config.siteUrl}/blog/second
●  Dry run complete. No changes made.`;
const success = `│  1 posts to publish:
│    + Second (new post) [bsky: will post]
●    Uploaded image blob: bafkreiabc
◇  Created: ${newUri}
●    Created Bluesky post: ${social.uri}
●  Published: 1
●  Updated: 0
●  Bluesky posts: 1`;
const source = (title, uri) =>
  `---\ntitle: ${title}\ndate: 2023-01-01\n${uri ? 'atUri: ' + uri + '\n' : ''}---\nPost body\n`;

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'publish-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const root = join(dir, 'site');
  function write(file, content) {
    mkdirSync(dirname(join(root, file)), {recursive: true});
    writeFileSync(join(root, file), content);
  }
  const state = {
    publication: {uri: config.publicationUri},
    posts: {
      [first]: {
        atUri,
        contentHash: hash(source('First', atUri)),
        bskyPostRef: {...social, uri: social.uri + 'first'}
      }
    }
  };
  write(first, source('First', atUri));
  write(second, source('Second'));
  write(stateFile, JSON.stringify(state));
  write('sequoia.json', JSON.stringify(config));
  return {dir, root, write, state};
}

test('a rename retains the hash and social reference, but an edit still requires an update', t => {
  const {root, write, state} = fixture(t);
  const moved = 'src/posts/moved.md';
  renameSync(join(root, first), join(root, moved));
  const result = inspectPublication(root);
  assert.equal(result.renamed, true);
  assert.deepEqual(result.state.posts[moved], state.posts[first]);
  assert.equal(result.state.posts[first], undefined);
  assert.deepEqual(
    result.changes.map(post => post.file),
    [second]
  );
  write(moved, source('Renamed', atUri));
  assert.equal(inspectPublication(root).changes.find(post => post.file === moved).atUri, atUri);
});

test('inconsistent local identities stop publication', t => {
  const {root, write, state} = fixture(t);
  write(first, source('First'));
  assert.throws(() => inspectPublication(root), /mismatched/);
  write(first, source('First', newUri));
  assert.throws(() => inspectPublication(root), /mismatched/);
  write(first, source('First', atUri));
  write(second, source('First?'));
  assert.throws(() => inspectPublication(root), /Duplicate Sequoia path/);
  write(second, source('Different', atUri));
  assert.throws(() => inspectPublication(root), /duplicate atUri/);
  write(stateFile, JSON.stringify({...state, posts: {...state.posts, [second]: state.posts[first]}}));
  assert.throws(() => inspectPublication(root), /duplicate document/);
  write(stateFile, JSON.stringify(state));
  write(second, source('Second'));
  rmSync(join(root, first));
  assert.throws(() => inspectPublication(root), /deleted published/);
});

test('the pinned offline CLI agrees with the planner on creates, updates and no-ops', t => {
  const {root, dir, write} = fixture(t);
  const preview = () =>
    execFileSync(
      process.execPath,
      [resolve('node_modules/sequoia-cli/dist/index.js'), 'publish', '--dry-run', '--verbose'],
      {
        cwd: root,
        encoding: 'utf8',
        env: {
          HOME: dir,
          CI: 'true',
          PDS_URL: pds,
          ...cliEnvironment(undefined, {})
        }
      }
    );
  write(first, source('Renamed', atUri));
  const plan = checkDryRun(preview(), inspectPublication(root).changes, config.siteUrl);
  assert.equal(plan.length, 2);
  assert.equal(plan.find(p => p.path === '/blog/renamed').atUri, atUri);
  assert.equal(plan.find(p => p.path === '/blog/second').share, false);
  write(first, source('First', atUri));
  rmSync(join(root, second));
  assert.deepEqual(checkDryRun(preview(), [], config.siteUrl), []);
});

function remoteApi(documents = [existing], owner = account, feed) {
  return async input => {
    const url = new URL(input);
    assert.equal(url.searchParams.get('repo'), account.did);
    if (url.pathname.endsWith('.describeRepo')) return Response.json(owner);
    if (url.searchParams.get('collection') === 'app.bsky.feed.post') {
      assert.ok(feed, 'unexpected Bluesky lookup');
      return Response.json(feed(url.searchParams.get('cursor')));
    }
    return Response.json({records: documents});
  };
}

test('the CLI uses UTC and a PDS-verified handle only on the real write', async () => {
  const env = {TZ: 'Europe/London', ATP_IDENTIFIER: 'wrong.invalid', ATP_APP_PASSWORD: 'test'};
  const preview = cliEnvironment(undefined, env);
  assert.equal(preview.TZ, 'UTC');
  assert.notEqual(preview.ATP_APP_PASSWORD, env.ATP_APP_PASSWORD);
  const plan = [{atUri, path: '/blog/first', share: false}];
  const handle = await checkRemote(plan, plan, pds, remoteApi());
  const actual = cliEnvironment(handle, env);
  assert.equal(actual.ATP_IDENTIFIER, account.handle);
  assert.equal(actual.ATP_APP_PASSWORD, env.ATP_APP_PASSWORD);
  assert.equal(actual.TZ, 'UTC');
  const instant = execFileSync(process.execPath, ['-p', "new Date('2024-06-15T09:00').toISOString()"], {
    env: actual,
    encoding: 'utf8'
  });
  assert.equal(instant.trim(), '2024-06-15T09:00:00.000Z');
  for (const invalid of [{did: 'did:plc:other'}, {handleIsCorrect: false}, {handle: ''}]) {
    await assert.rejects(
      checkRemote(plan, plan, pds, remoteApi([existing], {...account, ...invalid})),
      /publication account/
    );
  }
});

test('unattached Bluesky shares block a new share even after a title change', async () => {
  const create = {path: '/blog/second', share: true};
  const update = {path: '/blog/renamed', atUri, share: true};
  for (const [post, external] of [
    [create, {uri: config.siteUrl + '/blog/second/'}],
    [update, {uri: config.siteUrl + '/blog/first'}],
    [update, {uri: config.siteUrl + '/blog/older', associatedRefs: [{uri: atUri}]}]
  ]) {
    const feed = cursor =>
      cursor ? {records: [{uri: social.uri, value: {embed: {external}}}]} : {records: [], cursor: 'next'};
    await assert.rejects(
      checkRemote([post], [post], pds, remoteApi([existing], account, feed)),
      /existing Bluesky share/
    );
  }
});

test('check every PDS page, including aliases, unrelated sites and malformed responses', async t => {
  const {root} = fixture(t);
  const plan = inspectPublication(root).changes;
  const duplicate = {uri: newUri, value: {site: config.publicationUri, path: '/blog/second/'}};
  const request = async url =>
    Response.json(
      new URL(url).searchParams.has('cursor') ? {records: [duplicate]} : {records: [existing], cursor: 'next'}
    );
  await assert.rejects(checkRemote(plan, [], pds, request), /already has/);
  await checkRemote(plan, [], pds, remoteApi([{...duplicate, value: {...duplicate.value, site: 'another'}}]));
  for (const payload of [
    {records: [existing, existing]},
    {records: [{}]},
    {records: [], cursor: 'loop'},
    {}
  ]) {
    await assert.rejects(checkRemote(plan, [], pds, async () => Response.json(payload)));
  }
  await assert.rejects(
    checkRemote(plan, [], pds, async () => new Response(null, {status: 503})),
    /HTTP 503/
  );
  const edit = [{atUri, path: '/blog/new-title'}];
  await checkRemote(edit, [], pds, remoteApi());
  await assert.rejects(
    checkRemote(edit, [], pds, async () => Response.json({records: []})),
    /missing/
  );
  await assert.rejects(
    checkRemote(edit, [], pds, async () =>
      Response.json({records: [{...existing, value: {...existing.value, bskyPostRef: social}}]})
    ),
    /Bluesky/
  );
});

test('verify intent, actual records and social references before saving', t => {
  const {root, state} = fixture(t);
  const changes = inspectPublication(root).changes;
  const validate = out => checkDryRun(out, changes, config.siteUrl);
  for (const output of [
    unchanged,
    dry.replace('+ Second', '~ Second'),
    dry.replace('blog/second', 'blog/other'),
    dry.replace('will post', 'exists')
  ]) {
    assert.throws(() => validate(output));
  }
  const plan = validate(dry);
  state.posts[second] = {atUri: newUri, bskyPostRef: social};
  confirmPublication(success, plan, state);
  assert.throws(() => confirmPublication(success.replace(newUri, atUri), plan, state), /document/);
  assert.throws(() => confirmPublication(success.replace(social.uri, 'absent'), plan, state), /Bluesky/);
  assert.throws(
    () => confirmPublication(success.replace('Bluesky posts: 1', 'Bluesky posts: 2'), plan, state),
    /total/
  );
});

// The only remote is another directory under this test's temporary root.
function deployment(t, embed = false) {
  const {dir, root, write, state} = fixture(t);
  const directory = join(dir, 'backup');
  const remote = join(dir, 'origin.git');
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: 'pipe'}).trim();
  write('data/hobby.json', '{}');
  write('src/assets/images/social-preview/first.jpeg', 'fixture');
  write('src/assets/images/opengraph-default.jpg', 'fixture');
  if (embed) {
    write(second, source('Second') + '{% include "components/gallery.njk" %}\n');
    write('dist/blog/second/index.html', `<article class="h-entry"><div class="e-content">
      <p>Post body</p><div class="gallery"><figure><img alt="Example ---- atUri: text"></figure></div>
      </div></article>`);
  }
  git('init', '--bare', remote);
  git('init', '-b', 'develop');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  git('config', 'commit.gpgsign', 'false');
  git('remote', 'add', 'origin', remote);
  git('add', '.');
  git('commit', '-m', 'Source');
  git('push', 'origin', 'develop');
  const events = [];
  function cli(work, preview, handle) {
    const updated = inspectPublication(work, {prepared: true}).changes.length;
    if (preview) return updated ? dry : unchanged;
    assert.equal(handle, account.handle);
    events.push('create', 'share');
    const markdown = readFileSync(join(work, second), 'utf8').replace(
      /\n---\n/,
      `\natUri: "${newUri}"\n---\n`
    );
    writeFileSync(join(work, second), markdown);
    state.posts[second] = {atUri: newUri, contentHash: hash(markdown), bskyPostRef: social};
    writeFileSync(join(work, stateFile), JSON.stringify(state));
    return success;
  }
  const advance = () => {
    const commit = git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'Competing push');
    git('push', 'origin', commit + ':refs/heads/develop');
  };
  const options = {
    root,
    directory,
    run: '42',
    pds,
    request: remoteApi([existing], account, () => ({records: []})),
    cli
  };
  return {options, events, git, advance, remote};
}

test('an upload retry after saving state does not repeat the remote writes', async t => {
  const {options, events, git, remote} = deployment(t);
  assert.equal(await publishSite(options), true);
  assert.equal(currentRelease(options.root), true);
  assert.equal(git('--git-dir', remote, 'rev-parse', 'develop'), git('rev-parse', 'HEAD'));
  const backup = file => JSON.parse(readFileSync(join(options.directory, file)));
  assert.equal(backup(stateFile).posts[second].atUri, newUri);
  assert.ok(backup('frontmatter.json')[second].includes(newUri));
  assert.ok(!backup('frontmatter.json')[second].includes('Post body'));
  assert.equal(existsSync(join(options.directory, 'diagnostics.json')), false);
  assert.equal(await publishSite(options), true);
  assert.deepEqual(events, ['create', 'share']);
});

test('a new gallery gets its URI once, with no generated text in Git or recovery data', async t => {
  const {options, git, events} = deployment(t, true);
  const {root, directory} = options;
  const read = () => readFileSync(join(root, second), 'utf8');
  const before = read();
  assert.deepEqual(
    previewPublication(root).map(p => p.file),
    [second]
  );
  let staged;
  await publishSite({
    ...options,
    cli(work, preview, handle) {
      assert.notEqual(work, root);
      const input = readFileSync(join(work, second), 'utf8');
      if (preview) staged = input;
      assert.equal(input, staged);
      assert.equal(read(), before);
      assert.match(readFrontMatter(input)[config.textContentField], /Example ---- atUri: text/);
      assert.doesNotMatch(input.split('\n')[1], /---|atUri:/);
      return options.cli(work, preview, handle);
    }
  });
  assert.equal(read(), before.replace('\n---\n', `\natUri: "${newUri}"\n---\n`));
  assert.equal(git('show', 'HEAD:' + second), read().trim());
  for (const file of [stateFile, 'summary.json', 'frontmatter.json']) {
    assert.doesNotMatch(
      readFileSync(join(directory, file), 'utf8'),
      /sequoiaText|Post body|Example ----/
    );
  }
  assert.deepEqual(inspectPublication(root).changes, []);
  assert.deepEqual(previewPublication(root), []);
  assert.deepEqual(events, ['create', 'share']);

  // A change to the rendered text alone updates the existing document.
  const page = join(root, 'dist/blog/second/index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('Example ---- atUri: text', 'New caption'));
  const updates = previewPublication(root);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].atUri, newUri);
  assert.equal(updates[0].share, false);
});

test('a failed gallery publication preserves recovery identities without changing sources', async t => {
  const {options} = deployment(t, true);
  const {root, directory} = options;
  const read = () => readFileSync(join(root, second), 'utf8');
  const before = read();
  let stage;
  await assert.rejects(
    publishSite({
      ...options,
      cli(work, preview, handle) {
        stage = work;
        const log = options.cli(work, preview, handle);
        if (!preview) throw new Error('interrupted after create');
        return log;
      }
    }),
    /interrupted after create/
  );
  assert.equal(existsSync(stage), false);
  assert.equal(read(), before);
  const recovered = JSON.parse(readFileSync(join(directory, 'frontmatter.json')))[second];
  assert.ok(recovered.includes(newUri));
  assert.doesNotMatch(recovered, /sequoiaText|Post body|Example ----/);
  assert.throws(() => currentRelease(root), /Unresolved/);
});

test('an interruption between external create and local write stops every retry', async t => {
  const {options, events, git, remote} = deployment(t);
  await assert.rejects(
    publishSite({
      ...options,
      cli: (_, preview) => {
        if (preview) return dry;
        events.push('create');
        throw new Error('interrupted');
      }
    }),
    /interrupted/
  );
  const marker = JSON.parse(git('--git-dir', remote, 'show', 'sequoia-pending:pending.json'));
  assert.equal(marker.source, git('rev-parse', 'HEAD'));
  assert.equal(marker.plan[0].file, second);
  await assert.rejects(publishSite(options), /Unresolved/);
  assert.deepEqual(events, ['create']);
});

test('a failed upload with exit 0 identifies the Post and preserves the pending record', async t => {
  const {options, events} = deployment(t, true);
  const {root, directory} = options;
  const file = join(root, second);
  const before = readFileSync(file, 'utf8').replace(
    'title: Second',
    'title: Second\nogImage: second.jpeg'
  );
  writeFileSync(file, before);
  const errors = [];
  t.mock.method(console, 'error', line => errors.push(line));
  await assert.rejects(
    publishSite({
      ...options,
      cli(work, preview, handle) {
        const log = options.cli(work, preview, handle);
        if (preview) return log;
        return {
          status: 0,
          stdout: log.replace('Uploaded image blob: bafkreiabc', 'Uploading cover image: second.jpeg'),
          stderr:
            'Error uploading image /private/tmp/second.jpeg: Authorization: Bearer secret\nPost body'
        };
      }
    }),
    /reported an error/
  );
  const issue = {reason: 'Cover upload failed', file: second, cover: 'second.jpeg'};
  assert.deepEqual(JSON.parse(readFileSync(join(directory, 'diagnostics.json'))), {
    phase: 'publish',
    exitCode: 0,
    issues: [issue]
  });
  assert.deepEqual(errors, ['[Sequoia publish] ' + JSON.stringify(issue)]);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.equal(JSON.parse(readFileSync(join(root, stateFile))).posts[second], undefined);
  assert.equal(JSON.parse(readFileSync(join(directory, stateFile))).posts[second].atUri, newUri);
  await assert.rejects(publishSite(options), /Unresolved/);
  assert.deepEqual(events, ['create', 'share']);
});

test('dry-run errors on unchanged Posts are diagnosed before reserving a batch', async t => {
  const {options} = deployment(t);
  const errors = [];
  t.mock.method(console, 'error', line => errors.push(line));
  await assert.rejects(
    publishSite({
      ...options,
      cli: () => ({
        status: 0,
        stdout: unchanged,
        stderr: 'Error parsing first.md: YAMLException\nsequoiaText: secret\n---\nPost body'
      })
    }),
    /reported an error/
  );
  const report = JSON.parse(readFileSync(join(options.directory, 'diagnostics.json')));
  assert.deepEqual(report, {
    phase: 'dry-run',
    exitCode: 0,
    issues: [{reason: 'Post parsing failed', file: first}]
  });
  assert.doesNotMatch(errors.join(''), /secret|Post body|sequoiaText/);
  assert.equal(currentRelease(options.root), true);
});

test('nonzero exits retain file diagnostics without echoing either CLI stream', async t => {
  const {options} = deployment(t);
  const errors = [];
  t.mock.method(console, 'error', line => errors.push(line));
  await assert.rejects(
    publishSite({
      ...options,
      cli: (_, preview) =>
        preview
          ? dry
          : {
              status: 1,
              stdout: '◇  Error publishing "second.md"\n■  secret error response',
              stderr: 'Authorization: Bearer secret\nhttps://pds.invalid/?token=secret'
            }
    }),
    /did not complete/
  );
  const report = JSON.parse(readFileSync(join(options.directory, 'diagnostics.json')));
  assert.deepEqual(report, {
    phase: 'publish',
    exitCode: 1,
    issues: [{reason: 'Post publication failed', file: second}]
  });
  assert.match(errors.join(''), /second\.md/);
  assert.doesNotMatch(errors.join(''), /secret|Authorization|pds.invalid/);
  assert.throws(() => currentRelease(options.root), /Unresolved/);
});

test('a rejected state push cannot clear the pending record', async t => {
  const {options, events, advance} = deployment(t);
  await assert.rejects(
    publishSite({
      ...options,
      cli: (...args) => {
        if (!args[1]) advance();
        return options.cli(...args);
      }
    }),
    /push/
  );
  await assert.rejects(publishSite(options), /Unresolved/);
  assert.deepEqual(events, ['create', 'share']);
});

test('a stale revision is skipped before publish and cannot pass the upload gate', async t => {
  const {options, events, advance} = deployment(t);
  advance();
  assert.equal(await publishSite(options), false);
  assert.equal(currentRelease(options.root), false);
  assert.deepEqual(events, []);
});

test('an incomplete PDS lookup blocks a create before the pending branch is needed', async t => {
  const {options, events} = deployment(t);
  await assert.rejects(
    publishSite({...options, request: async () => Response.json({records: []})}),
    /missing/
  );
  assert.equal(currentRelease(options.root), true);
  assert.deepEqual(events, []);
});

const workflow = load(readFileSync('.github/workflows/deploy-to-bunny.yml', 'utf8'));

test('deployment requires a seeded site and exports checks for the saved revision', () => {
  const {steps, outputs} = workflow.jobs.build_and_deploy_job;
  const target = steps.find(step => step.id === 'target');
  assert.ok(steps.indexOf(target) < steps.findIndex(step => step.id === 'publication'));
  assert.match(target.run, /bunny-sites\.js --preflight/);
  assert.ok(steps.slice(0, steps.indexOf(target)).some(step => step.run?.includes('@bunny.net/cli@0.25.1')));
  const release = steps.find(step => step.id === 'release');
  assert.match(release.run, /npm run build\s+npm run check\s+node helpers\/check-deployment.js --plan/);
  assert.match(release.run, /revision=\$\(git rev-parse HEAD\).*GITHUB_OUTPUT/);
  assert.match(release.run, /node helpers\/publish-site.js --ready/);
  assert.equal(release.if, "steps.publication.outputs.ready == 'true'");
  assert.deepEqual(outputs, {
    ready: '${{ steps.release.outputs.ready }}',
    revision: '${{ steps.release.outputs.revision }}',
    checks: '${{ steps.release.outputs.checks }}',
    deploy_id: '${{ steps.deploy.outputs.deploy_id }}'
  });
  const upload = steps.at(-1);
  assert.equal(upload.id, 'deploy');
  assert.match(upload.run, /bunny-sites\.js --deploy/);
  assert.equal(upload.if, "steps.release.outputs.ready == 'true'");
  assert.equal(upload.env.EXPECTED_CURRENT, '${{ steps.target.outputs.current }}');
  assert.equal(upload.env.EXPECTED_STORAGE_ID, '${{ steps.target.outputs.storage_id }}');
  assert.equal(upload.env.GIT_CEILING_DIRECTORIES, '${{ github.workspace }}');
  assert.deepEqual(steps.filter(step => step.env?.BUNNYNET_API_KEY), [target, upload]);
  assert.doesNotMatch(JSON.stringify(steps), /bunnycdn-storage-deploy|STORAGE_PASSWORD/);
  const probe = steps.findIndex(step => step.run?.includes('connect-mage.sh'));
  assert.ok(probe > 0 && probe < steps.findIndex(step => step.run?.includes('data:sync')));
  assert.doesNotMatch(JSON.stringify(steps), /\/webhook/);
});

test('retrying Mage rechecks the live build and develop without publishing or uploading', () => {
  const delivery = workflow.jobs.verify_and_deliver;
  assert.equal(delivery.needs, 'build_and_deploy_job');
  assert.equal(delivery.if, "needs.build_and_deploy_job.outputs.ready == 'true'");
  assert.deepEqual(delivery.permissions ?? workflow.permissions, {contents: 'read'});
  assert.doesNotMatch(JSON.stringify(delivery), /bunny-sites\.js|ACCESS_KEY|ATP_APP_PASSWORD|npm run build/);
  assert.equal(delivery.steps[0].with.ref, '${{ needs.build_and_deploy_job.outputs.revision }}');
  const [verify, tailscale, probe, current, mage] = delivery.steps.slice(-5);
  assert.equal(verify.run, 'node helpers/check-deployment.js --saved');
  assert.deepEqual(verify.env, {
    BUNNY_DEPLOY_ID: '${{ needs.build_and_deploy_job.outputs.deploy_id }}',
    DEPLOYMENT_CHECKS: '${{ needs.build_and_deploy_job.outputs.checks }}'
  });
  assert.match(tailscale.uses, /^tailscale\/github-action@/);
  assert.equal(probe.run, 'bash helpers/connect-mage.sh');
  assert.equal(current.run, 'node helpers/publish-site.js --ready');
  for (const step of [verify, tailscale, probe, current]) {
    assert.equal(step.if, undefined);
    assert.equal(step['continue-on-error'], undefined);
  }
  assert.deepEqual(mage.env, {MAGE_API_TOKEN: '${{ secrets.MAGE_API_TOKEN }}'});
  assert.match(mage.run, /for endpoint in notes\/webhook blog\/webhook/);
  assert.match(mage.run, /--retry 3\b[\s\S]*--output "\$response"/);
  assert.match(mage.run, /--json '\{"mode":"publish"\}' "https:\/\/mage\.chrismcleod\.dev\/\$endpoint"/);
  assert.match(mage.run, /\|\|\s+! jq -e .* "\$response"/);
  assert.equal(mage.if, "steps.current.outputs.ready == 'true'");
});
