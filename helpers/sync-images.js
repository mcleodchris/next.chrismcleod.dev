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
 * Entries are only ever added or updated, never deleted, and the file is
 * written atomically.
 */

import {mageSettings, openSnapshot} from './snapshot.js';
import { normaliseUrl } from '../config/images/manifest.js';
import {
  collidingBasenames,
  mageEntry,
  mapLimit,
  probeImage,
  scanContentUrls
} from './image-probe.js';

const {origin, token} = mageSettings();
const reprobe = process.argv.includes('--reprobe');
const snapshot = openSnapshot(new URL('../data/images.json', import.meta.url), {images: {}});
const {images} = snapshot.data;
let mage = 0;
let probed = 0;

// 1. mage
if (!token) {
  console.warn('[images:sync] MAGE_API_TOKEN is not set; skipping mage');
} else {
  try {
    const response = await fetch(`${origin}/images/list`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const records = await response.json();
    if (!Array.isArray(records)) {
      console.error('[images:sync] mage response is not an array; nothing written');
      process.exit(1);
    }
    if (!records.length && Object.values(images).some(entry => entry.source === 'mage')) {
      console.warn('[images:sync] suspicious empty response from mage; no mage entries changed');
    }
    for (const record of records) {
      const entry = mageEntry(record);
      if (!entry) continue;
      images[normaliseUrl(record.original)] = entry;
      mage++;
    }
  } catch (error) {
    console.warn(`[images:sync] could not read mage (${error.message}); continuing without it`);
  }
}

// 2. probe
const contentUrls = scanContentUrls();
const toProbe = contentUrls.filter(url =>
  reprobe ? images[url]?.source !== 'mage' : !images[url]
);
if (toProbe.length) console.log(`[images:sync] probing ${toProbe.length} images…`);
const unreachable = [];
await mapLimit(toProbe, 4, async url => {
  try {
    images[url] = await probeImage(url);
    probed++;
  } catch (error) {
    unreachable.push(`${url} (${error.message})`);
  }
});

// 3. collisions
const colliding = [...collidingBasenames([...Object.keys(images), ...contentUrls]).values()].flat();
for (const url of colliding) {
  if (images[url]) images[url].variants = {};
}

// write
const sorted = Object.fromEntries(Object.keys(images).sort().map(url => [url, images[url]]));
const updated = snapshot.save({version: 1, images: sorted});

if (colliding.length) console.log(`[images:sync] shared basenames, rendered without variants:\n  ${colliding.join('\n  ')}`);
if (unreachable.length) console.warn(`[images:sync] could not download, no entry written:\n  ${unreachable.join('\n  ')}`);
console.log(
  `[images:sync] ${Object.keys(sorted).length} entries; ${mage} from mage, ${probed} probed, ` +
    `${colliding.length} collision-only, ${unreachable.length} unreachable; ` +
    (updated ? 'data/images.json updated' : 'no change')
);
