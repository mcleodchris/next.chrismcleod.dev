import assert from 'node:assert/strict';
import {test} from 'node:test';
import {publicationIssues} from './sequoia-diagnostics.js';

const first = 'src/posts/first.md';
const second = 'src/posts/second.md';
const uri = 'at://did:plc:test/site.standard.document/';
const input = (id, cover) =>
  `---\ntitle: Post\natUri: ${uri + id}\nogImage: ${cover}\n---\nPrivate text`;
const inputs = new Map([
  [first, input('one', '📺-first.jpeg')],
  [second, input('two', 'second.jpeg')]
]);

test('late stderr identifies the right failed upload after a later success, without duplicates', () => {
  const out = [
    '●    Uploading cover image: 📺-first.jpeg',
    '◇  Updated: ' + uri + 'one',
    '●    Uploading cover image: second.jpeg',
    '●    Uploaded image blob: bafkreixyz',
    '◇  Updated: ' + uri + 'two',
    '●  Updated: 2'
  ].join('\r\n');
  const err =
    '\x1b[31mError uploading image /home/runner/work/site/📺-first.jpeg:\x1b[0m secret\n';
  assert.deepEqual(publicationIssues(inputs, out, err + err), [
    {reason: 'Cover upload failed', file: first, cover: '📺-first.jpeg'}
  ]);
  assert.deepEqual(publicationIssues(inputs, out, ''), [
    {reason: 'Cover upload unconfirmed', file: first, cover: '📺-first.jpeg'}
  ]);
});

test('missing and oversized covers, publication and social errors retain only known names', () => {
  const out = [
    '■    Cover image "/private/📺-first.jpeg" must be less than 1MB',
    '▲    Cover image not found: second.jpeg',
    '◇  Updated: ' + uri + 'two',
    '▲    Failed to create Bluesky post: private response',
    '◇  Error publishing "first.md"',
    '■  Authorization: Bearer secret'
  ].join('\n');
  assert.deepEqual(publicationIssues(inputs, out, ''), [
    {reason: 'Cover is 1 MB or larger', file: first, cover: '📺-first.jpeg'},
    {reason: 'Cover image not found', file: second, cover: 'second.jpeg'},
    {reason: 'Bluesky share or backlink failed', file: second},
    {reason: 'Post publication failed', file: first}
  ]);
});

test('new document share failures use the CLI front matter confirmation', () => {
  const out = [
    '●    Uploaded image blob: bafkreixyz',
    '◇  Created: ' + uri + 'new',
    '●    Updated frontmatter in second.md',
    '●    Created Bluesky post: at://did:plc:test/app.bsky.feed.post/new',
    '▲    Failed to create Bluesky post: backlink error'
  ].join('\n');
  assert.deepEqual(publicationIssues(inputs, out, ''), [
    {reason: 'Bluesky share or backlink failed', file: second}
  ]);
});

test('unknown or ambiguous names never echo raw error text or guess the owner', () => {
  const duplicated = new Map(inputs);
  duplicated.set('src/posts/other/second.md', input('three', 'second.jpeg'));
  const errors = [
    'Error uploading image /private/second.jpeg: secret',
    'Error publishing "second.md"',
    'Error parsing /private/key.md: credentials',
    'Cover image not found: https://example.test/?token=secret'
  ].join('\n');
  assert.deepEqual(publicationIssues(duplicated, '', errors), [
    {reason: 'Cover upload failed'},
    {reason: 'Post publication failed'},
    {reason: 'Post parsing failed'},
    {reason: 'Cover image not found'}
  ]);
});
