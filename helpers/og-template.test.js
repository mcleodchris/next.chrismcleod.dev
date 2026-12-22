import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  readFileSync,
  existsSync,
  mkdtempSync,
  writeFileSync,
  rmSync
} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import sharp from 'sharp';
import {readFrontMatter} from './front-matter.js';
import {generateImages} from './generate-og-images.js';
import {fitTitle, renderOgTemplate} from './og-template.js';

test('long words, punctuation and emoji fit without cutting off the title', () => {
  for (const title of [
    '👋🏻 Bye, Facebook.',
    'Adding Site Search to Eleventy with <pagefind-search> & RSS',
    'm'.repeat(90)
  ]) {
    const {lines, size} = fitTitle(title);
    assert.equal(lines.join(' '), title);
    assert.ok(size > 0 && lines.length <= 4);
  }
});

test('a new month does not change earlier covers', () => {
  const cover = months =>
    renderOgTemplate({title: 'Hello', date: new Date(2025, 2, 11), months});
  const months = Array(12).fill(0);
  const before = cover(months);
  months[2] = months[4] = 3;
  assert.equal(cover(months), before);
  months[0] = 1;
  assert.notEqual(cover(months), before);
});

test('the first deployment replaces unversioned JPEGs in place without a force flag', async t => {
  const root = mkdtempSync(join(tmpdir(), 'legacy-covers-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const file = join(root, 'src/posts/2025-03-11-example.md');
  const post = join(root, 'src/assets/images/social-preview/example-preview.jpeg');
  const site = join(root, 'src/assets/images/opengraph-default.jpg');
  mkdirSync(dirname(file), {recursive: true});
  mkdirSync(dirname(post), {recursive: true});
  const source = '---\ntitle: Example\ndate: 2025-03-11\nogImage: example-preview.jpeg\natUri: at://did:plc:example/site.standard.document/abc\n---\n\nPost.\n';
  writeFileSync(file, source);
  writeFileSync(post, 'old cover');
  writeFileSync(site, 'old site card');

  // A local production build can precede CI's first publishing step.
  const dist = join(root, 'dist');
  const output = join(dist, 'assets/images/social-preview/example-preview.jpeg');
  await generateImages({root, previewDir: dist});
  assert.equal((await sharp(output).metadata()).format, 'jpeg');
  assert.equal(readFileSync(file, 'utf8'), source);
  assert.equal(readFileSync(post, 'utf8'), 'old cover');
  assert.equal(readFileSync(site, 'utf8'), 'old site card');

  await generateImages({root});
  assert.deepEqual(readFileSync(output), readFileSync(post));
  for (const image of [post, site]) {
    assert.equal((await sharp(image).metadata()).format, 'jpeg');
  }
  const updated = readFileSync(file, 'utf8');
  const clean = join(root, 'clean');
  await generateImages({root, previewDir: clean});
  assert.deepEqual(
    readFileSync(join(clean, 'assets/images/social-preview/example-preview.jpeg')),
    readFileSync(post)
  );
  assert.equal(updated.replace(/\nogImageVersion: [a-f0-9]{16}/, ''), source);
  await generateImages({root});
  assert.equal(readFileSync(file, 'utf8'), updated);
});

test('preview is read-only and the publishing step versions the same cover once', async t => {
  const root = mkdtempSync(join(tmpdir(), 'post-covers-'));
  t.after(() => rmSync(root, {recursive: true, force: true}));
  const previewDir = join(root, 'preview');
  const posts = join(root, 'src/posts');
  mkdirSync(posts, {recursive: true});
  const file = join(posts, '2026-01-10-example.md');
  const source =
    '---\ntitle: Example\ndate: 2026-01-10\natUri: at://did:plc:example/site.standard.document/abc\n---\n\nPost.\n';
  writeFileSync(file, source);
  const md = () => readFileSync(file, 'utf8');
  const image = 'assets/images/social-preview/example-preview.jpeg';
  const local = join(previewDir, image);
  const live = join(root, 'src', image);
  await generateImages({root, previewDir});
  assert.equal(md(), source);
  assert.ok(!existsSync(live));
  const {format, width, height} = await sharp(local).metadata();
  assert.deepEqual([format, width, height], ['jpeg', 1200, 630]);
  await generateImages({root});
  assert.deepEqual(readFileSync(local), readFileSync(live));
  const first = md();
  const data = readFrontMatter(first);
  assert.equal(data.atUri, readFrontMatter(source).atUri);
  assert.match(data.ogImageVersion, /^[a-f0-9]{16}$/);
  assert.equal(data.ogImage, 'example-preview.jpeg');
  await generateImages({root, force: true});
  assert.equal(md(), first);
  writeFileSync(file, first.replace('title: Example', 'title: Example.'));
  await generateImages({root});
  const revised = readFrontMatter(md());
  assert.equal(revised.ogImage, data.ogImage);
  assert.notEqual(revised.ogImageVersion, data.ogImageVersion);
  assert.equal(revised.redirectFrom, undefined);
});
