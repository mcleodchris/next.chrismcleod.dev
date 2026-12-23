/**
 * Generates OpenGraph preview images for all blog posts.
 *
 * Usage:
 *   npm run og           — generate new or changed images and record their versions
 *   npm run og -- --force — regenerate even unchanged images
 *
 * A post whose ogImage no longer matches its title's Slug has been renamed
 * (docs/adr/0002): it gets a new image, its old URL is added to redirectFrom,
 * and the old image is deleted unless another post still uses it.
 *
 * Edit helpers/og-template.js to change the SVG design.
 * Images are written to src/assets/images/social-preview/ and committed to the repo.
 * Site builds reuse matching JPEGs and render missing or changed ones in the output directory.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createHash } from 'node:crypto';
import sharp from 'sharp';

import { renderOgTemplate, renderSiteCard } from './og-template.js';
import { toDate } from '../config/utils/index.js';
import { calendar } from '../config/filters/archive.js';
import { formerUrl, identity } from '../config/identity/index.js';
import { appendToList, readFrontMatter, setValue } from './front-matter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
// Stable input digest, independent of the platform's JPEG encoder. Sequoia
// hashes the Markdown, so a changed cover needs a change in the file, too.
const versionOf = svg => createHash('sha256').update(svg).digest('hex').slice(0, 16);

async function writeCard(svg, file) {
  const image = await sharp(Buffer.from(svg)).jpeg({ quality: 91, chromaSubsampling: '4:4:4' }).toBuffer();
  if (image.length >= 1_000_000) throw new Error('Cover too large for Sequoia: ' + file);
  fs.writeFileSync(file, image);
}

// Only the explicit og command may update source files. Each Eleventy output
// directory has its own disposable version index outside the published site.
export async function generateImages({ root = ROOT, previewDir, force = false } = {}) {
  const POSTS_DIR = path.join(root, 'src/posts');
  const imagesDir = path.join(previewDir || path.join(root, 'src'), 'assets/images');
  const OUTPUT_DIR = path.join(imagesDir, 'social-preview');
  const cacheFile = previewDir && path.join(root, '.cache', `card-versions-${versionOf(path.resolve(previewDir))}.json`);
  if (cacheFile) fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  const cache = cacheFile && fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const posts = fs
    .readdirSync(POSTS_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const filePath = path.join(POSTS_DIR, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = readFrontMatter(content);
      if (!data?.title || !data.date || !Number.isFinite(+toDate(data.date))) {
        throw new Error('Missing title or invalid date in ' + file);
      }
      return { file, filePath, content, data, date: toDate(data.date) };
    });

  const { columns, first } = calendar(posts);
  const siteCard = renderSiteCard(columns);
  await writeCard(siteCard, path.join(imagesDir, 'opengraph-default.jpg'));

  // Each post's ogImage as this run leaves it, and the images renamed posts stopped using:
  // a retired image is deleted after every post is processed, if no post refers to it then.
  const finalImages = new Map(posts.map(({ filePath, data }) => [filePath, data?.ogImage]));
  const retiredImages = new Set();

  let generated = 0;
  let skipped = 0;
  let frontmatterUpdated = 0;
  let renamed = 0;
  let failed = 0;

  for (const { file, filePath, content, data, date } of posts) {
    const jpegFilename = identity('post', data.title).previewImage;
    const jpegPath = path.join(OUTPUT_DIR, jpegFilename);
    const isRenamed = Boolean(data.ogImage) && data.ogImage !== jpegFilename;
    const months = columns[date.getFullYear() - first].cells;
    const svg = renderOgTemplate({ title: data.title, date, months });
    const version = versionOf(svg);
    const previous = previewDir ? cache[jpegFilename] : data.ogImageVersion;

    const committed = path.join(root, 'src/assets/images/social-preview', jpegFilename);
    if (!force && previous === version && (previewDir || !isRenamed) && fs.existsSync(jpegPath)) {
      skipped++;
    } else if (previewDir && !force && data.ogImage === jpegFilename &&
               data.ogImageVersion === version && fs.existsSync(committed)) {
      fs.copyFileSync(committed, jpegPath);
      skipped++;
    } else {
      await writeCard(svg, jpegPath);
      generated++;
    }
    if (previewDir) {
      cache[jpegFilename] = version;
      continue;
    }
    if (data.ogImage === jpegFilename && previous === version) continue;

    // A post with its own permalink does not move when its title changes.
    const former = isRenamed && !data.permalink ? formerUrl('post', data.title, data.ogImage) : undefined;
    let updated;
    try {
      updated = setValue(content, 'ogImage', jpegFilename);
      updated = setValue(updated, 'ogImageVersion', version);
      if (former) updated = appendToList(updated, 'redirectFrom', former);
    } catch (err) {
      // The new image stays; the post still names its old one, so the next run tries again.
      console.error(`✗ ${file}: ${err.message}; front matter unchanged`);
      failed++;
      continue;
    }
    finalImages.set(filePath, jpegFilename);

    if (isRenamed) {
      renamed++;
      console.log(`  renamed from ${data.ogImage}${former ? `; ${former} now redirects` : ''}`);
      retiredImages.add(data.ogImage);
    }

    if (updated !== content) {
      fs.writeFileSync(filePath, updated);
      frontmatterUpdated++;
    }
  }

  if (previewDir) {
    cache['opengraph-default.jpg'] = versionOf(siteCard);
    fs.writeFileSync(cacheFile, JSON.stringify(cache));
    console.log(`[cards] ${generated} rendered, ${skipped} reused, plus the site card.`);
    return cache;
  }

  const stillUsed = new Set(finalImages.values());
  for (const image of retiredImages) {
    const oldPath = path.join(OUTPUT_DIR, path.basename(image));
    if (!stillUsed.has(image) && fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
  }

  console.log(
    `\nDone: ${generated} generated, ${renamed} renamed, ${skipped} skipped, ${frontmatterUpdated} frontmatter updated, ${failed} failed`
  );
  if (failed > 0) throw new Error('Failed to update preview image metadata');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await generateImages({ force: process.argv.includes('--force') });
}
