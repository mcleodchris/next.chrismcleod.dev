/**
 * Refreshes the committed image manifest, data/images.json.
 *
 * Usage:
 *   MAGE_API_TOKEN=... npm run images:sync [-- --reprobe]
 *
 * 1. Reads every upload record from mage (when MAGE_API_TOKEN is set).
 * 2. Probes CDN image URLs in content that the manifest does not know yet
 *    (--reprobe probes every probe-sourced entry again).
 * 3. Clears the variants of every image whose basename another URL shares,
 *    because the CDN's flat resized/ folder holds only one set per basename.
 * 4. Atomically saves only originals referenced by the site's public sources.
 */

import {mageSettings, openSnapshot} from './snapshot.js';
import {isCdnImage, normaliseUrl} from '../config/images/manifest.js';
import {
  collidingBasenames,
  mageEntry,
  mapLimit,
  probeImage,
  scanContentUrls
} from './image-probe.js';

async function updateMage(images, inventory, origin, token) {
  if (!token) {
    console.warn('[images:sync] MAGE_API_TOKEN is not set; skipping mage');
    return 0;
  }
  let records;
  try {
    const response = await fetch(`${origin}/images/list`, {
      headers: {Authorization: `Bearer ${token}`},
      redirect: 'error',
      signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    records = await response.json();
  } catch (error) {
    console.warn(
      `[images:sync] could not read mage (${error.message}); continuing without it`
    );
    return 0;
  }
  if (!Array.isArray(records))
    throw new Error('Mage response is not an array, nothing written');
  if (!records.length && Object.values(images).some(entry => entry.source === 'mage')) {
    console.warn(
      '[images:sync] suspicious empty response from mage; no mage entries changed'
    );
  }
  let count = 0;
  for (const record of records) {
    // Even a partial upload can occupy the shared resized filename.
    if (typeof record?.original === 'string' && isCdnImage(record.original))
      inventory.add(normaliseUrl(record.original));
    const entry = mageEntry(record);
    if (!entry) continue;
    images[normaliseUrl(record.original)] = entry;
    count++;
  }
  if (count !== records.length)
    console.warn(`[images:sync] ignored ${records.length - count} invalid mage records`);
  return count;
}

export async function syncImages(
  file,
  {origin, token, reprobe = false, contentUrls = scanContentUrls()}
) {
  const snapshot = openSnapshot(file, {images: {}});
  const {images} = snapshot.data;
  const referenced = new Set(Array.from(contentUrls, normaliseUrl));
  const inventory = new Set([...Object.keys(images), ...referenced]);
  const mage = await updateMage(images, inventory, origin, token);

  // Check all uploads, but keep unreferenced URLs out of both Git and CI logs.
  const collisions = new Set([...collidingBasenames(inventory).values()].flat());
  const colliding = [...referenced].filter(url => collisions.has(url));
  const toProbe = [...referenced].filter(url => {
    const entry = images[url];
    if (!entry) return true;
    if (entry.source === 'mage') return false;
    // An empty object marks a collision. A complete probe always has format
    // keys, even when every size is absent. Only retry a collision when the
    // inventory is available and the other original is gone.
    if (!Object.keys(entry.variants).length) return mage > 0 && !collisions.has(url);
    return reprobe;
  });
  const unreachable = [];
  await mapLimit(toProbe, 4, async url => {
    try {
      images[url] = await probeImage(url);
    } catch (error) {
      unreachable.push(`${url} (${error.message})`);
    }
  });

  for (const url of colliding) {
    if (images[url]) images[url].variants = {};
  }

  const keys = [...referenced].filter(url => images[url]).sort();
  const sorted = Object.fromEntries(keys.map(url => [url, images[url]]));
  const updated = snapshot.save({version: 1, images: sorted});
  return {
    updated,
    count: keys.length,
    mage,
    probed: toProbe.length - unreachable.length,
    colliding,
    unreachable
  };
}

if (import.meta.main) {
  const file = new URL('../data/images.json', import.meta.url);
  const {updated, count, mage, probed, colliding, unreachable} = await syncImages(file, {
    ...mageSettings(),
    reprobe: process.argv.includes('--reprobe')
  });
  if (colliding.length)
    console.log(
      `[images:sync] shared basenames, rendered without variants:\n  ${colliding.join('\n  ')}`
    );
  if (unreachable.length)
    console.warn(
      `[images:sync] incomplete probes, changes skipped:\n  ${unreachable.join('\n  ')}`
    );
  console.log(
    `[images:sync] ${count} entries; ${mage} Mage records read, ${probed} probed, ` +
      `${colliding.length} collision-only, ${unreachable.length} unreachable; ` +
      (updated ? 'data/images.json updated' : 'no change')
  );
}
