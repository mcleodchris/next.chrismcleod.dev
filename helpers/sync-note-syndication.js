import {mageSettings, openSnapshot} from './snapshot.js';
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
  const snapshot = openSnapshot(file);
  snapshot.save(mergeCopies(snapshot.data, await response.json()));
}

if (import.meta.main) {
  const {origin, token} = mageSettings();
  await syncCopies(new URL('../data/note-syndication.json', import.meta.url), origin, token);
}
