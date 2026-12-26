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
import { createHash } from 'node:crypto';
import sharp from 'sharp';

import { renderOgTemplate, renderSiteCard } from './og-template.js';
import { hashedFilename } from '../config/assets/filename.js';
import { siteDate, toDate } from '../config/utils/index.js';
import { calendar } from '../config/filters/archive.js';
import { formerUrl, identity } from '../config/identity/index.js';
import { appendToList, readFrontMatter, setValue } from './front-matter.js';

const ROOT = path.join(import.meta.dirname, '..');
// Stable input digest, independent of the platform's JPEG encoder. Sequoia
// hashes the Markdown, so a changed cover needs a change in the file, too.
const versionOf = svg => createHash('sha256').update(svg).digest('hex').slice(0, 16);

async function renderCard(svg, file) {
  const image = await sharp(Buffer.from(svg)).jpeg({ quality: 91, chromaSubsampling: '4:4:4' }).toBuffer();
  if (image.length >= 1_000_000) throw new Error('Cover too large for Sequoia: ' + file);
  return image;
}

// Only the explicit og command may update source files. The site and preview
// use the same JPEGs under content-hashed public names.
export async function generateImages({ root = ROOT, previewDir, previous, force = false } = {}) {
  const POSTS_DIR = path.join(root, 'src/posts');
  const imagesDir = path.join(root, 'src/assets/images');
  const OUTPUT_DIR = path.join(imagesDir, 'social-preview');
  const cards = new Map();
  fs.mkdirSync(previewDir ? path.join(previewDir, 'assets/images/social-preview') : OUTPUT_DIR, {recursive: true});

  async function publicCard(title, name, svg, version, committed) {
    const cached = previous?.get(title);
    const available = cached && fs.existsSync(path.join(previewDir, cached.path));
    if (!force && !committed && available && cached.version === version) {
      cards.set(title, cached);
      return;
    }
    const bytes = committed ? fs.readFileSync(committed) : await renderCard(svg, name);
    const publicPath = '/assets/images/' + hashedFilename(name, bytes);
    if (!available || cached.path !== publicPath || force) {
      fs.writeFileSync(path.join(previewDir, publicPath), bytes);
    }
    cards.set(title, {version, path: publicPath});
  }

  const posts = fs
    .readdirSync(POSTS_DIR)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const filePath = path.join(POSTS_DIR, file);
      const content = fs.readFileSync(filePath, 'utf-8');
      const data = readFrontMatter(content);
      const date = toDate(data?.date);
      if (!data?.title || !data.date || !Number.isFinite(+date)) {
        throw new Error('Missing title or invalid date in ' + file);
      }
      return { file, filePath, content, data, date };
    });

  const { columns, first } = calendar(posts);
  const siteCard = renderSiteCard(columns);
  const siteName = 'opengraph-default.jpg';
  if (previewDir) await publicCard('', siteName, siteCard, versionOf(siteCard));
  else fs.writeFileSync(path.join(imagesDir, siteName), await renderCard(siteCard, siteName));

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
    const months = columns[siteDate(date).year - first].cells;
    const svg = renderOgTemplate({ title: data.title, date, months });
    const version = versionOf(svg);
    const current = data.ogImage === jpegFilename && data.ogImageVersion === version;
    const reuse = !force && current && fs.existsSync(jpegPath);
    if (previewDir) {
      await publicCard(data.title, 'social-preview/' + jpegFilename, svg, version, reuse && jpegPath);
      continue;
    }
    if (reuse) {
      skipped++;
    } else {
      fs.writeFileSync(jpegPath, await renderCard(svg, jpegPath));
      generated++;
    }
    if (current) continue;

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

  if (previewDir) return cards;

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

if (import.meta.main) {
  await generateImages({ force: process.argv.includes('--force') });
}
