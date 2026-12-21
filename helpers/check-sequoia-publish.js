import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';

// Sequoia 0.5.7 can save the post hash and exit successfully even if a
// cover upload fails. Check its combined stdout/stderr before committing state.
export function checkSequoiaPublish(output) {
  // Remove Clack's one-character status symbol and indentation, including in CI.
  const log = stripVTControlCharacters(output).replace(/^.[ \t]{2,}/gm, '');
  const failure = /^(?:Error uploading image |Error publishing |Errors: [1-9]|Cover image |Failed to create Bluesky post|Auto-sync failed)/m;
  if (failure.test(log)) {
    throw new Error('Sequoia reported an error. Check the publish log before committing state.');
  }

  const planned = Number(log.match(/^(\d+) posts to publish:$/m)?.[1]);
  if (Number.isNaN(planned) && /^All posts are up to date\. Nothing to publish\.$/m.test(log)) return 0;

  let uploaded = false;
  let created = 0;
  let updated = 0;
  for (const line of log.split(/\r?\n/)) {
    if (/^Uploaded image blob: b[a-z2-7]+$/.test(line)) {
      if (uploaded) throw new Error('Unmatched Sequoia cover upload.');
      uploaded = true;
    } else if (/^(Created|Updated): at:\/\/[^/]+\/site\.standard\.document\/\S+$/.test(line)) {
      if (!uploaded) throw new Error(`Missing cover upload for ${line}`);
      uploaded = false;
      if (line.startsWith('Created:')) created++;
      else updated++;
    }
  }
  if (
    !planned || uploaded || created + updated !== planned ||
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

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const count = checkSequoiaPublish(readFileSync(process.argv[2], 'utf8'));
  console.log(`Verified ${count} Sequoia document and cover uploads.`);
}
