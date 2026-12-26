import { readFileSync } from 'node:fs';
import { stripVTControlCharacters } from 'node:util';

// Use the same confirmations for the release checks and the recovery report.
export const uploadedBlob = /^Uploaded image blob: b[a-z2-7]+$/;
export const documentWrite = /^(Created|Updated): (at:\/\/[^/]+\/site\.standard\.document\/\S+)$/;

// Remove Clack's one-character status symbol and indentation, including in CI.
export function normaliseLog(output) {
  return stripVTControlCharacters(output).replace(/\r\n?/g, '\n').replace(/^.[ \t]{2,}/gm, '');
}

// Sequoia 0.5.7 can skip files or save a post hash after an error and exit 0.
// Always inspect both stdout and stderr, including for an apparent no-op.
function checkedLog(output) {
  const log = normaliseLog(output);
  const failure =
    /^(?:Error parsing |Error uploading image |Error publishing |Errors: [1-9]|Cover image |Failed to create Bluesky post|Auto-sync failed)/m;
  if (failure.test(log)) {
    throw new Error('Sequoia reported an error. See the recovery instructions in docs/publishing.md.');
  }

  const planned = Number(log.match(/^(\d+) posts to publish:$/m)?.[1]);
  if (Number.isNaN(planned) && /^All posts are up to date\. Nothing to publish\.$/m.test(log))
    return { log, planned: 0 };
  if (!planned) throw new Error('Unconfirmed Sequoia publication plan.');
  return { log, planned };
}

// Verbose dry runs print a canonical URL below each intended write. Match
// those paths against the local changes, including the create/update decision.
export function checkDryRun(output, changes, siteUrl) {
  const { log, planned } = checkedLog(output);
  if (planned !== changes.length || (planned && !/^Dry run complete\. No changes made\.$/m.test(log))) {
    throw new Error('Sequoia dry run did not confirm the expected number of changes.');
  }
  const expected = new Map(changes.map(post => [siteUrl + post.path, post]));
  const plan = [];
  const entry =
    /^([+~]) .+ \((?:new post|content changed)\) \[bsky: (exists|will post|skipped, older than \d+ days)\]\r?\n(https:\/\/\S+)$/gm;
  for (const [, sign, social, url] of log.matchAll(entry)) {
    const post = expected.get(url);
    if (
      !post ||
      Boolean(post.atUri) !== (sign === '~') ||
      Boolean(post.bskyPostRef) !== (social === 'exists')
    ) {
      throw new Error(post ? 'Unexpected Sequoia action for ' + post.file : 'Unexpected Sequoia URL.');
    }
    expected.delete(url);
    plan.push({ ...post, share: social === 'will post' });
  }
  if (expected.size) throw new Error('Missing Sequoia action for ' + expected.keys().next().value);
  return plan;
}

export function checkSequoiaPublish(output) {
  const { log, planned } = checkedLog(output);
  if (planned === 0) return 0;

  let uploaded = false;
  let created = 0;
  let updated = 0;
  for (const line of log.split(/\r?\n/)) {
    if (uploadedBlob.test(line)) {
      if (uploaded) throw new Error('Unmatched Sequoia cover upload.');
      uploaded = true;
    } else if (documentWrite.test(line)) {
      if (!uploaded) throw new Error('Missing cover upload confirmation.');
      uploaded = false;
      if (line.startsWith('Created:')) created++;
      else updated++;
    }
  }
  if (
    uploaded ||
    created + updated !== planned ||
    Number(log.match(/^Published: (\d+)$/m)?.[1]) !== created ||
    Number(log.match(/^Updated: (\d+)$/m)?.[1]) !== updated
  ) {
    throw new Error('Incomplete Sequoia publish. Check the planned posts, uploads and final totals.');
  }
  const existing = log.match(/\[bsky: exists\]$/gm) ?? [];
  const skipped = log.match(/^Bluesky post already exists, skipping$/gm) ?? [];
  if (existing.length !== skipped.length) {
    throw new Error('Sequoia did not confirm all existing Bluesky references.');
  }
  return planned;
}

// Use the order from the verbose dry run. Sequoia processes its sorted list
// serially, logging each record and any new social reference before the next.
export function confirmPublication(output, plan, state) {
  if (checkSequoiaPublish(output) !== plan.length)
    throw new Error('Publication count changed after dry run.');
  const { log } = checkedLog(output);
  const writes = [...log.matchAll(/^(Created|Updated|Created Bluesky post): (at:\/\/\S+)$/gm)];
  let index = 0;
  for (const post of plan) {
    const saved = state.posts[post.file];
    const document = writes[index++];
    if (
      !saved ||
      document?.[1] !== (post.atUri ? 'Updated' : 'Created') ||
      document[2] !== saved.atUri ||
      (post.atUri && saved.atUri !== post.atUri)
    ) {
      throw new Error('Unexpected published document for ' + post.file);
    }
    const ref = saved.bskyPostRef;
    if (post.share) {
      const social = writes[index++];
      if (!ref || social?.[1] !== 'Created Bluesky post' || social[2] !== ref.uri) {
        throw new Error('Missing Bluesky confirmation for ' + post.file);
      }
    } else if (ref?.uri !== post.bskyPostRef?.uri || ref?.cid !== post.bskyPostRef?.cid) {
      throw new Error('Changed Bluesky reference for ' + post.file);
    }
  }
  if (index !== writes.length) throw new Error('Unexpected extra publication.');
  const shares = Number(log.match(/^Bluesky posts: (\d+)$/m)?.[1] ?? 0);
  if (shares !== plan.filter(post => post.share).length) throw new Error('Unexpected Bluesky total.');
}

if (import.meta.main) {
  const count = checkSequoiaPublish(readFileSync(process.argv[2], 'utf8'));
  console.log(`Verified ${count} Sequoia document and cover uploads.`);
}
