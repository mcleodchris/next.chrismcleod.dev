import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import meta from '../src/_data/meta.js';

// Read the expected local file, never a path supplied by a remote response.
// Check final bytes independently of the generator and its SVG fingerprint.
export function checkedCover(dir, href, logicalPath) {
  const hash = href?.match(/\.([a-f0-9]{12})\.jpe?g$/)?.[1];
  const path = logicalPath.replace(/\.jpe?g$/, extension => '.' + hash + extension);
  const expected = new URL(path, meta.url);
  if (!hash || URL.parse(href)?.href !== expected.href) {
    throw new Error(`Expected a hashed local og:image for ${logicalPath}.`);
  }
  const body = readFileSync(join(dir, path));
  if (createHash('sha256').update(body).digest('hex').slice(0, 12) !== hash) {
    throw new Error(`Incorrect content hash: ${path}`);
  }
  return {path: expected.pathname, body};
}

// Resolve logical names from the actual release. Check the bytes on disk
// independently of Eleventy's in-memory compilation cache.
export function compiledAssets(dir) {
  const assets = new Map();
  for (const [folder, extension] of [['css', 'css'], ['scripts', 'js']]) {
    const prefix = `/assets/${folder}/`;
    for (const filename of readdirSync(join(dir, prefix))) {
      const path = prefix + filename;
      const match = /^([\w-]+)\.([a-f0-9]{12})\.(css|js)$/.exec(filename);
      if (!match || match[3] !== extension) throw new Error(`Invalid asset filename: ${path}`);
      const name = `${match[1]}.${extension}`;
      if (assets.has(name)) throw new Error(`Multiple versions of ${name} in the build.`);
      const body = readFileSync(join(dir, path));
      const hash = createHash('sha256').update(body).digest('hex').slice(0, 12);
      if (hash !== match[2]) throw new Error(`Incorrect content hash: ${path}`);
      assets.set(name, {path, body});
    }
  }
  return assets;
}

export function invalidAssetReferences(site, assets) {
  const urls = new Set(Array.from(assets.values(), asset => meta.url + asset.path));
  const invalid = new Set();
  for (const file of site.htmlFiles) {
    const $ = site.loadDom(file);
    const base = new URL(site.rel(file), meta.url);
    function check(reference) {
      const url = URL.parse(reference, base);
      if (url?.origin !== meta.url || !/^\/assets\/(css|scripts)\//.test(url.pathname)) return;
      if (!urls.has(url.href)) invalid.add(`${site.rel(file)}: ${reference}`);
    }
    // Inspect actual references so code samples in blog posts don't count.
    for (const node of $('[href], [src], script')) {
      if (node.attribs.href) check(node.attribs.href);
      if (node.attribs.src) check(node.attribs.src);
      if (node.name === 'script' && !node.attribs.src) {
        for (const [, src] of $(node).text().matchAll(/\bimport\s*\(\s*["']([^"']+)["']/g)) check(src);
      }
    }
  }
  return [...invalid];
}
