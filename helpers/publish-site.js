// The only entry point that publishes. See docs/publishing.md for recovery.
import {execFileSync, spawnSync} from 'node:child_process';
import {appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import config from '../sequoia.json' with {type: 'json'};
import {checkDryRun, confirmPublication} from './check-sequoia-publish.js';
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
  const result = spawnSync('./node_modules/.bin/sequoia', args, {
    cwd: root,
    env: cliEnvironment(handle),
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024
  });
  if (result.error) throw result.error;
  const log = result.stdout + '\n' + result.stderr;
  if (result.status !== 0) {
    console.error(log);
    throw new Error('Sequoia did not complete.');
  }
  return log;
}

// Keep only tracked publication data. No Markdown bodies, raw logs or credentials.
function backup(root, directory, plan) {
  copyFileSync(join(root, stateFile), join(directory, stateFile));
  const entries = {};
  for (const {file} of plan) {
    const source = readFileSync(join(root, file), 'utf8');
    entries[file] = source.match(/^---\r?\n[\s\S]*?\r?\n---/)?.[0];
  }
  writeFileSync(join(directory, 'frontmatter.json'), JSON.stringify(entries, null, 2));
}

export async function publishSite({root, directory, run, pds, request, cli = sequoia}) {
  if (!currentRelease(root)) return false;
  const {state, posts, changes, renamed} = inspectPublication(root);
  if (renamed) writeFileSync(join(root, stateFile), JSON.stringify(state, null, 2));
  const plan = checkDryRun(cli(root, true), changes, config.siteUrl);
  const source = git(root, ['rev-parse', 'HEAD']);
  const summary = JSON.stringify({run, source, plan}, null, 2);
  mkdirSync(directory, {recursive: true});
  writeFileSync(join(directory, 'summary.json'), summary);
  console.log(
    `Sequoia plans ${plan.length} writes, including ${plan.filter(p => !p.atUri).length} creates and ${plan.filter(p => p.share).length} Bluesky shares.`
  );
  backup(root, directory, plan);
  if (plan.length) {
    const handle = await checkRemote(posts, plan, pds, request);
    if (!currentRelease(root)) return false;
    reserve(root, summary);
    try {
      const log = cli(root, false, handle);
      const after = inspectPublication(root);
      confirmPublication(log, plan, after.state);
      if (after.changes.length || after.renamed) throw new Error('Sequoia left unverified changes.');
    } finally {
      backup(root, directory, plan);
    }
  }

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

if (import.meta.main) {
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
