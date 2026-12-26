// The only entry point that publishes. See docs/publishing.md for recovery.
import {execFileSync, spawnSync} from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import config from '../sequoia.json' with {type: 'json'};
import {checkDryRun, confirmPublication} from './check-sequoia-publish.js';
import {originalSource} from './sequoia-content.js';
import {publicationIssues} from './sequoia-diagnostics.js';
import {checkRemote, inspectPublication, stateFile} from './sequoia-state.js';

const branch = 'refs/heads/develop';
const pending = 'refs/heads/sequoia-pending';

function git(root, args, input) {
  return execFileSync('git', args, {cwd: root, input, encoding: 'utf8', stdio: 'pipe'}).trimEnd();
}

export function currentRelease(root) {
  const refs = git(root, ['ls-remote', '--refs', 'origin', branch, pending]);
  const lines = refs.split('\n');
  if (lines.some(line => line.endsWith('\t' + pending))) {
    throw new Error('Unresolved Sequoia publication. See docs/publishing.md before retrying.');
  }
  return lines.includes(git(root, ['rev-parse', 'HEAD']) + '\t' + branch);
}

// An independent root commit cannot fast-forward a pending branch. A runner
// lost between AT writes leaves this guard in place even without artifacts.
function reserve(root, summary) {
  const blob = git(root, ['hash-object', '-w', '--stdin'], summary);
  const tree = git(root, ['mktree'], `100644 blob ${blob}\tpending.json\n`);
  const commit = git(root, ['commit-tree', tree, '-m', 'Sequoia publication in progress [skip ci]']);
  git(root, ['push', '--atomic', 'origin', commit + ':' + pending]);
}

// Sequoia uses the process timezone for timestamps without an offset. Keep
// those original instants in UTC even when the site build runs in London.
export function cliEnvironment(handle, env = process.env) {
  return {
    ...env,
    TZ: 'UTC',
    ATP_IDENTIFIER: handle ?? 'dry-run.invalid',
    ATP_APP_PASSWORD: handle ? env.ATP_APP_PASSWORD : 'unused'
  };
}

function sequoia(root, dryRun, handle) {
  const args = ['publish', ...(dryRun ? ['--dry-run', '--verbose'] : [])];
  const binary = resolve(import.meta.dirname, '../node_modules/.bin/sequoia');
  return spawnSync(binary, args, {
    cwd: root,
    env: cliEnvironment(handle),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
}

// Treat an unsuccessful exit and a successful exit with an invalid result
// identically. Neither the CLI's raw output nor the spawn result is safe to log.
function verifyRun(result, phase, inputs, directory, verify) {
  const {stdout, stderr, status} =
    typeof result === 'string' ? {stdout: result, stderr: '', status: 0} : result;
  try {
    if (result.error || status !== 0) throw new Error('Sequoia did not complete.');
    return verify((stdout ?? '') + '\n' + (stderr ?? ''));
  } catch (error) {
    const issues = publicationIssues(inputs, stdout ?? '', stderr ?? '');
    if (!issues.length)
      issues.push({reason: status === 0 ? 'Verification failed' : 'CLI did not complete'});
    const report = {phase, exitCode: status, issues};
    for (const issue of issues) console.error(`[Sequoia ${phase}] ${JSON.stringify(issue)}`);
    if (directory) {
      mkdirSync(directory, {recursive: true});
      writeFileSync(join(directory, 'diagnostics.json'), JSON.stringify(report, null, 2));
    }
    throw error;
  }
}

// Both CLI passes see identical bytes and the usual relative state keys.
// Only covers are read from the original checkout.
function prepare(root, work, cli, directory) {
  const {state, posts, changes, renamed, inputs} = inspectPublication(root);
  const settings = {...config, imagesDir: resolve(root, config.imagesDir)};
  writeFileSync(join(work, 'sequoia.json'), JSON.stringify(settings));
  writeFileSync(join(work, stateFile), JSON.stringify(state, null, 2));
  for (const [file, input] of inputs) {
    mkdirSync(dirname(join(work, file)), {recursive: true});
    writeFileSync(join(work, file), input);
  }
  const plan = verifyRun(cli(work, true), 'dry-run', inputs, directory, log =>
    checkDryRun(log, changes, config.siteUrl)
  );
  return {posts, plan, renamed, inputs};
}

export function previewPublication(root) {
  using work = mkdtempDisposableSync(join(tmpdir(), 'sequoia-'));
  return prepare(root, work.path, sequoia).plan;
}

// New documents need their assigned URI on the next build. Never copy a
// generated field, a changed body or an existing Post back from the CLI.
function saveNewUris(root, plan, after) {
  for (const {file, atUri} of plan) {
    if (atUri) continue;
    const source = originalSource(after.inputs.get(file));
    const target = join(root, file);
    if (source.replace(/^atUri: [^\r\n]*\r?\n/m, '') !== readFileSync(target, 'utf8'))
      throw new Error('Unexpected changes to ' + file);
    writeFileSync(target, source);
  }
}

// Keep only tracked publication data. No Markdown bodies, raw logs or credentials.
function backup(root, directory, plan) {
  copyFileSync(join(root, stateFile), join(directory, stateFile));
  const entries = {};
  for (const {file} of plan) {
    const source = originalSource(readFileSync(join(root, file), 'utf8'));
    entries[file] = source.match(/^---\r?\n[\s\S]*?\r?\n---/)?.[0];
  }
  writeFileSync(join(directory, 'frontmatter.json'), JSON.stringify(entries, null, 2));
}

export async function publishSite({root, directory, run, pds, request, cli = sequoia}) {
  if (!currentRelease(root)) return false;
  using work = mkdtempDisposableSync(join(tmpdir(), 'sequoia-'));
  const {posts, plan, renamed, inputs} = prepare(root, work.path, cli, directory);
  const source = git(root, ['rev-parse', 'HEAD']);
  const summary = JSON.stringify({run, source, plan}, null, 2);
  mkdirSync(directory, {recursive: true});
  writeFileSync(join(directory, 'summary.json'), summary);
  console.log(
    `Sequoia plans ${plan.length} writes, including ${plan.filter(p => !p.atUri).length} creates and ${plan.filter(p => p.share).length} Bluesky shares.`
  );
  backup(work.path, directory, plan);
  if (plan.length) {
    const handle = await checkRemote(posts, plan, pds, request);
    if (!currentRelease(root)) return false;
    reserve(root, summary);
    try {
      verifyRun(cli(work.path, false, handle), 'publish', inputs, directory, log => {
        const after = inspectPublication(work.path, {prepared: true});
        confirmPublication(log, plan, after.state);
        if (after.changes.length || after.renamed) throw new Error('Sequoia left unverified changes.');
        saveNewUris(root, plan, after);
      });
    } finally {
      backup(work.path, directory, plan);
    }
  }
  if (renamed || plan.length) copyFileSync(join(work.path, stateFile), join(root, stateFile));

  git(root, [
    'add',
    '--',
    stateFile,
    'src/posts/',
    'src/assets/images/social-preview/',
    'src/assets/images/opengraph-default.jpg',
    'data/'
  ]);
  if (git(root, ['diff', '--cached', '--name-only'])) {
    git(root, ['commit', '-m', 'Update generated state [skip ci]']);
    // Either the state reaches develop and we release the guard, or neither
    // ref changes. A competing push leaves enough information for recovery.
    git(root, ['push', '--atomic', 'origin', 'HEAD:' + branch, ...(plan.length ? [':' + pending] : [])]);
  } else if (plan.length) {
    throw new Error('Sequoia wrote records without a corresponding state change.');
  }
  return true;
}

if (import.meta.main && process.argv.includes('--dry-run')) {
  const plan = previewPublication(process.cwd());
  for (const post of plan) {
    console.log(`${post.atUri ? 'Update' : 'Create'} ${post.path}${post.share ? ' + Bluesky' : ''}`);
  }
  console.log(`Dry run: ${plan.length} documents, ${plan.filter(p => p.share).length} Bluesky shares.`);
} else if (import.meta.main) {
  const root = process.cwd();
  if (process.env.GITHUB_REF !== branch || !process.env.GITHUB_OUTPUT)
    throw new Error('Expected develop in Actions.');
  const checking = process.argv.includes('--ready');
  if (!checking && !process.env.ATP_APP_PASSWORD) throw new Error('Missing ATP_APP_PASSWORD.');
  const ready = checking
    ? currentRelease(root)
    : await publishSite({
        root,
        directory: join(process.env.RUNNER_TEMP, 'sequoia-recovery'),
        run: process.env.GITHUB_RUN_ID,
        pds: process.env.PDS_URL
      });
  if (!ready) console.log('A newer commit superseded this deployment.');
  appendFileSync(process.env.GITHUB_OUTPUT, `ready=${ready}\n`);
}
