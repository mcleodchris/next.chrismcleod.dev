import {readFileSync, renameSync, writeFileSync} from 'node:fs';
import meta from '../src/_data/meta.js';
import sequoia from '../sequoia.json' with {type: 'json'};

const {mastodonProfile, blueskyProfile} = meta.meta_data;
const did = sequoia.publicationUri.split('/')[2];

function networkFor(destination, copy) {
  if (typeof copy !== 'string') return;
  if (destination === 'mastodon') {
    const prefix = mastodonProfile + '/';
    if (copy.startsWith(prefix) && /^\d+$/.test(copy.slice(prefix.length)))
      return 'Mastodon';
  }
  if (destination === 'bluesky') {
    for (const profile of [blueskyProfile, 'https://bsky.app/profile/' + did]) {
      const prefix = profile + '/post/';
      if (copy.startsWith(prefix) && /^[a-z0-9]+$/.test(copy.slice(prefix.length)))
        return 'Bluesky';
    }
  }
}

// A retry may supply the second destination later. Never discard a known copy
// simply because it was absent from a subsequent response.
export function mergeCopies(previous, records) {
  if (!Array.isArray(records)) throw new Error('Expected an array of note copies');
  const next = structuredClone(previous);
  for (const {url, destination, syndicationUrl} of records) {
    const path =
      typeof url === 'string' && url.startsWith(meta.url) && url.slice(meta.url.length);
    const network = networkFor(destination, syndicationUrl);
    if (!network || !/^\/notes\/\d{12}\/$/.test(path)) {
      throw new Error('Invalid note or cross-post URL');
    }
    (next[path] ??= {})[network] = syndicationUrl;
  }
  return next;
}

export async function syncCopies(file, origin, token) {
  if (!token) throw new Error('MAGE_API_TOKEN is not set');
  const response = await fetch(new URL('/notes/syndication', origin), {
    headers: {Authorization: `Bearer ${token}`},
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`Mage returned HTTP ${response.status}`);
  const previous = readFileSync(file, 'utf8');
  const snapshot = mergeCopies(JSON.parse(previous), await response.json());
  const next = JSON.stringify(snapshot, null, 2) + '\n';
  if (previous === next) return;
  const temp = new URL(file.href + '.tmp');
  writeFileSync(temp, next);
  renameSync(temp, file);
}

if (import.meta.main) {
  try {
    process.loadEnvFile();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  await syncCopies(
    new URL('../data/note-syndication.json', import.meta.url),
    process.env.MAGE_URL || 'https://mage.chrismcleod.dev',
    process.env.MAGE_API_TOKEN
  );
}
