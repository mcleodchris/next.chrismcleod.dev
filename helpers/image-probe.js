/**
 * Facts about images on the CDN, for building the image manifest
 * (config/images/manifest.js describes its format).
 */

import fs from 'fs';
import path from 'path';
import {setTimeout as delay} from 'node:timers/promises';
import {walk} from './walk.js';
import sharp from 'sharp';
import {
  CANDIDATE_WIDTHS,
  FORMATS,
  RESIZED_BASE,
  basenameOf,
  isCdnImage,
  normaliseUrl,
  variantUrl
} from '../config/images/manifest.js';

const CDN_IMAGE =
  /https:\/\/assets\.chrismcleod\.dev\/[^"')\s]+\.(?:png|jpe?g|gif|webp|avif)/gi;

/** Original CDN URLs in public content, templates and page data. */
export const scanContentUrls = (src = path.join(import.meta.dirname, '../src')) => {
  const urls = new Set();
  for (const file of walk(src, f => /\.(md|njk|js|json)$/.test(f))) {
    const [folder, subfolder] = path.relative(src, file).split(path.sep);
    if (folder === 'likes' || (folder === 'pages' && subfolder === 'preview')) continue;
    for (const [url] of fs.readFileSync(file, 'utf8').matchAll(CDN_IMAGE)) {
      // A direct link to a resized file (e.g. the feed avatar) needs no
      // responsive markup and does not imply its original should be listed.
      if (!url.includes('/resized/')) urls.add(normaliseUrl(url));
    }
  }
  return [...urls].sort();
};

// A failed probe must not look like a missing variant. Retry a transient
// failure once, leaving rate-limited requests for the next sync.
async function request(url, method) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    let response;
    try {
      response = await fetch(url, {method, signal: AbortSignal.timeout(10000)});
      if (response.ok) {
        if (method === 'HEAD') return true;
        return Buffer.from(await response.arrayBuffer());
      }
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (response && !response.ok) {
      await response.body?.cancel();
      const {status} = response;
      if (method === 'HEAD' && (status === 404 || status === 410)) return false;
      if (
        attempt === 2 ||
        response.headers.has('retry-after') ||
        (status < 500 && status !== 408)
      ) {
        throw new Error(`${method} ${url} HTTP ${status}`);
      }
    }
    await delay(200);
  }
}

/**
 * Downloads the original to read its size, then checks which variants exist.
 * Returns a complete manifest entry, or throws if any result is uncertain.
 */
export const probeImage = async url => {
  // Variants are generated upright, so use the size after any EXIF rotation.
  const {autoOrient} = await sharp(await request(url, 'GET')).metadata();
  const {width, height} = autoOrient;

  const widths = [...new Set([...CANDIDATE_WIDTHS, width])].sort((a, b) => a - b);
  const variants = {};
  for (const format of FORMATS) {
    variants[format] = [];
    for (const w of widths) {
      if (await request(variantUrl(url, w, format), 'HEAD')) variants[format].push(w);
    }
  }
  return {width, height, variants, source: 'probe'};
};

/** A manifest entry from one mage `/images/list` record, or undefined if it is unusable. */
export const mageEntry = record => {
  if (typeof record?.original !== 'string' || !isCdnImage(record.original)) return;
  const variants = {};
  let resizedBase;
  // Mage generates all three formats. Reject a partial record before it can
  // overwrite the dimensions or variants from the last successful sync.
  for (const format of FORMATS) {
    const items = record.metadata?.[format];
    if (!Array.isArray(items) || !items.length) return;
    const widths = new Set();
    for (const item of items) {
      const {width, height, url} = item ?? {};
      if (!Number.isSafeInteger(width) || width < 1 || widths.has(width)) return;
      if (!Number.isSafeInteger(height) || height < 1) return;
      if (typeof url !== 'string' || !isCdnImage(url)) return;
      // Some older Mage uploads live under a different resized/ directory.
      const resized = normaliseUrl(url);
      resizedBase ??= resized.slice(0, resized.lastIndexOf('/'));
      if (resized !== variantUrl(record.original, width, format, {resizedBase})) return;
      widths.add(width);
    }
    variants[format] = [...widths].sort((a, b) => a - b);
  }
  const {width, height} = record.metadata.jpeg.reduce((a, b) =>
    b.width > a.width ? b : a
  );
  const entry = {width, height, variants, source: 'mage'};
  if (resizedBase !== RESIZED_BASE) entry.resizedBase = resizedBase;
  return entry;
};

/** Maps each basename shared by more than one distinct URL to those URLs. */
export const collidingBasenames = urls => {
  const groups = Map.groupBy(new Set(urls), basenameOf);
  return new Map([...groups].filter(([, members]) => members.length > 1));
};

/** Runs `task` over `items` with at most `limit` in flight. */
export const mapLimit = async (items, limit, task) => {
  const results = new Array(items.length);
  const queue = items.entries();
  const worker = async () => {
    for (const [i, item] of queue) results[i] = await task(item, i);
  };
  await Promise.all(Array.from({length: Math.min(limit, items.length)}, worker));
  return results;
};
