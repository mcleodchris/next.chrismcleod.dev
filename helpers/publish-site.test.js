import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {test} from 'node:test';
import {load} from 'js-yaml';
import config from '../sequoia.json' with {type: 'json'};
import {checkDryRun, confirmPublication} from './check-sequoia-publish.js';
import {cliEnvironment, currentRelease, publishSite} from './publish-site.js';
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
  const instant = execFileSync(process.execPath, ['-p', "new Date('2024-05-19T13:33').toISOString()"], {
    env: actual,
    encoding: 'utf8'
  });
  assert.equal(instant.trim(), '2024-05-19T13:33:00.000Z');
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
function deployment(t) {
  const {dir, root, write, state} = fixture(t);
  const directory = join(dir, 'backup');
  const remote = join(dir, 'origin.git');
  const git = (...args) => execFileSync('git', args, {cwd: root, encoding: 'utf8', stdio: 'pipe'}).trim();
  write('data/hobby.json', '{}');
  write('src/assets/images/social-preview/first.jpeg', 'fixture');
  write('src/assets/images/opengraph-default.jpg', 'fixture');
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
  function cli(_, preview, handle) {
    const updated = inspectPublication(root).changes.length;
    if (preview) return updated ? dry : unchanged;
    assert.equal(handle, account.handle);
    events.push('create', 'share');
    const markdown = source('Second', newUri);
    write(second, markdown);
    state.posts[second] = {atUri: newUri, contentHash: hash(markdown), bskyPostRef: social};
    write(stateFile, JSON.stringify(state));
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
  assert.equal(await publishSite(options), true);
  assert.deepEqual(events, ['create', 'share']);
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

test('a cover failure preserves the pending record even if Sequoia saved the hash', async t => {
  const {options, events} = deployment(t);
  await assert.rejects(
    publishSite({
      ...options,
      cli: (...args) => options.cli(...args).replace('Uploaded image blob', 'Cover image not found')
    }),
    /reported an error/
  );
  await assert.rejects(publishSite(options), /Unresolved/);
  assert.deepEqual(events, ['create', 'share']);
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

test('deployment checks the saved revision before upload and only then calls Mage', () => {
  const {steps} = load(readFileSync('.github/workflows/deploy-to-bunny.yml', 'utf8')).jobs
    .build_and_deploy_job;
  const release = steps.find(step => step.id === 'release');
  assert.match(release.run, /npm run build\s+npm run check\s+node helpers\/publish-site.js --ready/);
  assert.equal(release.if, "steps.publication.outputs.ready == 'true'");
  const [upload, mage] = steps.slice(steps.indexOf(release) + 1);
  assert.ok(upload.uses.includes('bunnycdn'));
  assert.match(mage.run, /notes\/webhook/);
  assert.equal(upload.if, "steps.release.outputs.ready == 'true'");
  assert.equal(mage.if, upload.if);
});
