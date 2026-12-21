/**
 * Checks a built site for known classes of bugs.
 *
 * Usage:
 *   node helpers/check-build.js <dir> [--preview] [--allow <check-name>]...
 *
 * Prints one line per check (PASS, FAIL or WARN for an allowed failure) and
 * exits with code 1 if any check that was not allowed failed.
 */

import fs from 'fs';
import { createHash } from 'node:crypto';
import path from 'path';
import * as cheerio from 'cheerio';
import { XMLValidator, XMLParser } from 'fast-xml-parser';
import { identity } from '../config/identity/index.js';
import { readFrontMatter } from './front-matter.js';

const ROOT = path.join(import.meta.dirname, '..');

const args = process.argv.slice(2);
const dir = args[0];
const allowed = new Set();
const preview = args.includes('--preview');
const fontPreloads = preview ? 0 : 3;
for (let i = 1; i < args.length; i++) {
  if (args[i] === '--allow' && args[i + 1]) allowed.add(args[++i]);
}

if (!dir || !fs.existsSync(dir)) {
  console.error('Usage: node helpers/check-build.js <dir> [--preview] [--allow <check-name>]...');
  process.exit(2);
}

const SYSTEM_TAG_PAGES = [
  'all', 'posts', 'timeline', 'bookmark', 'notes', 'graph', 'tagList', 'contentTags',
  'subscriptions', 'allBookmarks', 'allNotes', 'bookmarksFeed', 'bookmarksForFeed',
  'notesForFeed', 'postsForFeed', 'redirects'
];

const walk = (folder, filter, out = []) => {
  if (!fs.existsSync(folder)) return out;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) walk(full, filter, out);
    else if (filter(full)) out.push(full);
  }
  return out;
};

const frontMatter = file => readFrontMatter(fs.readFileSync(file, 'utf8'));

const rel = file => path.relative(dir, file);
const summarise = (problems, max = 5) =>
  `${problems.length} problem(s): ${problems.slice(0, max).join('; ')}${problems.length > max ? '; …' : ''}`;

const htmlFiles = walk(dir, f => f.endsWith('.html'));
const htmlCache = new Map();
const readHtml = file => {
  if (!htmlCache.has(file)) htmlCache.set(file, fs.readFileSync(file, 'utf8'));
  return htmlCache.get(file);
};
const domCache = new Map();
const loadDom = file => {
  if (!domCache.has(file)) domCache.set(file, cheerio.load(readHtml(file)));
  return domCache.get(file);
};

const checks = {
  'no-undefined-attributes': () => {
    const bad = htmlFiles.filter(f => readHtml(f).includes('="undefined"')).map(rel);
    return bad.length ? summarise(bad) : null;
  },

  'no-system-tag-pages': () => {
    const bad = SYSTEM_TAG_PAGES.filter(name => fs.existsSync(path.join(dir, 'tags', name)));
    return bad.length ? `system tag pages exist: ${bad.join(', ')}` : null;
  },

  'json-feeds-valid': () => {
    const problems = [];
    const feeds = walk(path.join(dir, 'follow'), f => path.basename(f) === 'feed.json');
    if (!feeds.length) return 'no JSON feeds found';
    for (const file of feeds) {
      let feed;
      try {
        feed = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (error) {
        problems.push(`${rel(file)}: ${error.message}`);
        continue;
      }
      if (typeof feed.version !== 'string') problems.push(`${rel(file)}: version`);
      if (typeof feed.title !== 'string') problems.push(`${rel(file)}: title`);
      if (!Array.isArray(feed.items)) {
        problems.push(`${rel(file)}: items`);
        continue;
      }
      feed.items.forEach((item, index) => {
        for (const key of ['id', 'url', 'title', 'content_html']) {
          if (typeof item[key] !== 'string') problems.push(`${rel(file)} item ${index}: ${key}`);
        }
        for (const key of ['summary', 'image']) {
          if (key in item && typeof item[key] !== 'string') {
            problems.push(`${rel(file)} item ${index}: ${key}`);
          }
        }
      });
    }
    return problems.length ? summarise(problems) : null;
  },

  'xml-feeds-valid': () => {
    const problems = [];
    const files = [
      path.join(dir, 'feed.xml'),
      path.join(dir, 'bookmarks/feed.xml'),
      path.join(dir, 'sitemap.xml'),
      ...walk(path.join(dir, 'follow'), f => /feed\.(atom|rss)$/.test(f))
    ];
    const parser = new XMLParser({ ignoreAttributes: false });
    for (const file of files) {
      if (!fs.existsSync(file)) {
        problems.push(`${rel(file)}: missing`);
        continue;
      }
      const text = fs.readFileSync(file, 'utf8');
      const valid = XMLValidator.validate(text);
      if (valid !== true) {
        problems.push(`${rel(file)}: ${valid.err.msg} (line ${valid.err.line})`);
        continue;
      }
      const doc = parser.parse(text);
      if (doc.urlset && /<loc>https?:\/\/[^/]+\/assets\//.test(text)) {
        problems.push(`${rel(file)}: asset included in sitemap`);
      }
      const text0 = value => (typeof value === 'object' ? value?.['#text'] : value);
      if (doc.feed && !String(text0(doc.feed.title) ?? '').trim()) {
        problems.push(`${rel(file)}: empty feed title`);
      }
      if (doc.rss && !String(text0(doc.rss.channel?.title) ?? '').trim()) {
        problems.push(`${rel(file)}: empty channel title`);
      }
      if (/(href|xml:base)="undefined|(href|xml:base)="[^"]*undefined/.test(text) ||
          /<link>[^<]*undefined/.test(text)) {
        problems.push(`${rel(file)}: link contains undefined`);
      }
    }
    return problems.length ? summarise(problems) : null;
  },

  'redirect-stubs': () => {
    const problems = [];
    let count = 0;
    const sources = walk(path.join(ROOT, 'src'), f => f.endsWith('.md'));
    for (const source of sources) {
      const data = frontMatter(source);
      if (!data?.redirectFrom) continue;
      const paths = [].concat(data.redirectFrom).filter(Boolean);
      for (const from of paths) {
        count++;
        const target = from.endsWith('.html')
          ? path.join(dir, from)
          : path.join(dir, from, 'index.html');
        if (!fs.existsSync(target) || !fs.readFileSync(target, 'utf8').includes('http-equiv="refresh"')) {
          problems.push(from);
        }
      }
    }
    return problems.length ? summarise(problems) : { detail: String(count) };
  },

  'note-urls-utc': () => {
    const notes = walk(path.join(ROOT, 'src', 'notes'), file => file.endsWith('.md'));
    if (!notes.length) return 'no individual notes found';
    const problems = [];
    for (const file of notes) {
      const utc = new Date(frontMatter(file)?.date);
      if (Number.isNaN(utc.getTime())) return `invalid note date in ${path.basename(file)}`;
      const slug = utc.toISOString().slice(0, 16).replace(/\D/g, '');
      if (!fs.existsSync(path.join(dir, 'notes', slug, 'index.html'))) problems.push(slug);
    }
    return problems.length ? summarise(problems) : { detail: notes.length };
  },

  'privacy-contact-links': () => {
    const $ = loadDom(path.join(dir, 'privacy', 'index.html'));
    for (const link of $('main a[href^="mailto:"], main a[href^="tel:"]')) {
      if (!link.attribs.href.split(':')[1].trim() || !$(link).text().trim()) {
        return 'privacy contact links need a destination and visible text';
      }
    }
    return null;
  },

  // The state file's `slug` is derived from the file name; the URL a record
  // links to is the post's Sequoia path, resolved from its title.
  'sequoia-slugs-resolve': () => {
    const stateFile = path.join(ROOT, '.sequoia-state.json');
    if (!fs.existsSync(stateFile)) return null;
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    const missing = [];
    for (const source of Object.keys(state.posts ?? {})) {
      const file = path.join(ROOT, source);
      if (!fs.existsSync(file)) continue;
      const { title } = frontMatter(file) ?? {};
      const postPath = identity('post', title).sequoiaPath;
      if (!fs.existsSync(path.join(dir, postPath, 'index.html'))) missing.push(postPath);
    }
    return missing.length ? summarise(missing) : null;
  },

  // A Slug never contains `/` (docs/adr/0001), so a deeper page is a redirect stub or a bug.
  'single-segment-pages': () => {
    const bad = htmlFiles
      .map(rel)
      .filter(file => /^(blog|bookmarks)\/[^/]+\/[^/]+\/index\.html$/.test(file))
      .filter(file => !readHtml(path.join(dir, file)).includes('http-equiv="refresh"'));
    return bad.length ? summarise(bad) : null;
  },

  'no-base-href': () => {
    const bad = htmlFiles.filter(f => readHtml(f).includes('<base href=')).map(rel);
    return bad.length ? summarise(bad) : null;
  },

  'picture-img-dimensions': () => {
    const problems = [];
    for (const file of htmlFiles) {
      if (!readHtml(file).includes('<picture')) continue;
      const $ = loadDom(file);
      $('picture img').each((_, img) => {
        const { width, height } = img.attribs;
        if (!/^\d+$/.test(width ?? '') || !/^\d+$/.test(height ?? '')) {
          problems.push(`${rel(file)}: ${img.attribs.src}`);
        }
      });
    }
    return problems.length ? `${problems.length} images without dimensions: ${problems.slice(0, 3).join('; ')}` : null;
  },

  'homepage-portrait': () => {
    const $ = loadDom(path.join(dir, 'index.html'));
    if (preview) {
      return $('img.u-photo, [href*="portrait-"]').length ? 'unexpected portrait in preview' : null;
    }
    const portrait = $('img.u-photo');
    const source = portrait.siblings('source[type="image/avif"]');
    const preload = $('link[rel="preload"][as="image"][type="image/avif"]');
    if (portrait.attr('fetchpriority') !== 'high' || portrait.attr('loading') === 'lazy') {
      return 'homepage portrait should load immediately at high priority';
    }
    const srcset = source.attr('srcset');
    if (!srcset || srcset !== preload.attr('imagesrcset') ||
        !source.attr('sizes') || source.attr('sizes') !== preload.attr('imagesizes')) {
      return 'portrait preload and picture must use the same candidates and sizes';
    }
    const files = srcset.split(',').map(candidate => candidate.trim().split(/\s+/)[0]);
    files.push(portrait.attr('src'));
    const missing = files.filter(file => !file || !fs.existsSync(path.join(dir, file)));
    return missing.length ? `missing portrait files: ${missing.join(', ')}` : null;
  },

  'tag-links-resolve': () => {
    const problems = new Set();
    for (const file of htmlFiles) {
      if (!readHtml(file).includes('/tags/')) continue;
      const $ = loadDom(file);
      $('a[href^="/tags/"]').each((_, a) => {
        const name = decodeURIComponent(a.attribs.href.split(/[?#]/)[0].replace(/^\/tags\//, '').replace(/\/$/, ''));
        if (!fs.existsSync(path.join(dir, 'tags', name, 'index.html'))) problems.add(`/tags/${name}`);
      });
    }
    return problems.size ? summarise([...problems]) : null;
  },

  'asset-content-versions': () => {
    const urls = new Set();
    for (const file of htmlFiles) {
      for (const [, url] of readHtml(file).matchAll(/(?:href="|src="|import\(")(\/assets\/(?:css|scripts)\/[^"]+)"/g)) {
        urls.add(url);
      }
    }
    const problems = [];
    for (const url of urls) {
      const [pathname, version] = url.split('?');
      const file = path.join(dir, pathname);
      if (!fs.existsSync(file)) problems.push(`missing ${pathname}`);
      else {
        const hash = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12);
        if (version !== `v=${hash}`) problems.push(`incorrect content version for ${url}`);
      }
    }
    return problems.length ? summarise(problems) : null;
  },

  'homepage-fonts': () => {
    const $ = loadDom(path.join(dir, 'index.html'));
    const fonts = $('link[rel="preload"][as="font"]').map((_, el) => el.attribs.href).get();
    const css = $('style').text();
    for (const font of fonts) {
      if (!font.startsWith('/assets/fonts/latin/') || !css.includes(font) || !fs.existsSync(path.join(dir, font))) {
        return `missing or unused Latin font preload: ${font}`;
      }
    }
    return fonts.length === fontPreloads ? null : `expected ${fontPreloads} static font preloads`;
  },

  'og-image-is-image': () => {
    const problems = new Set();
    for (const file of htmlFiles) {
      const match = readHtml(file).match(/<meta property="og:image" content="([^"]*)"/);
      if (!match) continue;
      const url = new URL(match[1]);
      if (!/^https?:\/\/.+\.(jpe?g|png|webp)(?:\?v=[a-f0-9]{16})?$/i.test(match[1]) ||
          (url.pathname.startsWith('/assets/images/') && !fs.existsSync(path.join(dir, decodeURIComponent(url.pathname))))) {
        problems.add(`${rel(file)}: ${match[1]}`);
      }
    }
    return problems.size ? summarise([...problems]) : null;
  }
};

let failed = false;
for (const [name, check] of Object.entries(checks)) {
  let result;
  try {
    result = check();
  } catch (error) {
    result = `check threw: ${error.message}`;
  }
  if (result === null || typeof result === 'object') {
    console.log(`PASS ${name}${result?.detail ? ` (${result.detail})` : ''}`);
  } else if (allowed.has(name)) {
    console.log(`WARN ${name}: ${result} (allowed)`);
  } else {
    console.log(`FAIL ${name}: ${result}`);
    failed = true;
  }
}

process.exit(failed ? 1 : 0);
