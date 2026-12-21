import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFrontMatter } from './front-matter.js';
import { createContentFile, fetchWebpageMetadata, generateFrontmatter, parseTags } from './shared-utils.js';

test('notes and posts get a unique ID, ISO date and their own fields', () => {
  const note = readFrontMatter(generateFrontmatter());
  const post = readFrontMatter(generateFrontmatter({ title: 'A: B', tags: parseTags(' The Web, , RSS') }));
  assert.deepEqual(Object.keys(note), ['id', 'date']);
  assert.notEqual(post.id, note.id);
  assert.equal(new Date(post.date).toISOString(), post.date);
  assert.equal(post.title, 'A: B');
  assert.deepEqual(post.tags, ['the-web', 'rss']);
});

test('new files go under src and cannot replace existing content', t => {
  t.mock.method(fs, 'mkdirSync', () => {});
  const existing = new Error('File exists');
  const write = t.mock.method(fs, 'writeFileSync', () => { throw existing; });
  assert.throws(() => createContentFile('posts', 'test.md', 'text'), existing);
  assert.deepEqual(write.mock.calls[0].arguments, [
    path.resolve(import.meta.dirname, '../src/posts/test.md'), 'text', { flag: 'wx' }
  ]);
});

test('bookmarks and likes retain page titles and h-entry references', async t => {
  const url = 'https://example.org/post/';
  t.mock.method(globalThis, 'fetch', async () => new Response(`
    <meta property="og:title" content="Page title"><meta property="og:site_name" content="Site">
    <article class="h-entry">
      <h1 class="p-name">Post</h1><p class="p-summary">Summary</p>
      <a class="p-author h-card"><b class="p-name">Jane</b></a>
      <figure class="u-featured"><img src="cover.jpg"></figure>
    </article>`));
  const { title, hEntry } = await fetchWebpageMetadata(url);
  assert.equal(title, 'Page title');
  assert.deepEqual(hEntry, {
    url, type: 'entry', name: 'Post', summary: 'Summary', author: 'Jane', featured: 'cover.jpg', publication: 'Site'
  });
});
