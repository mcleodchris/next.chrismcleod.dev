import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDryRun, checkSequoiaPublish } from './check-sequoia-publish.js';

const publish = `│  2 posts to publish:
│    ~ Older post (content changed) [bsky: exists]
│    + New post (new post) [bsky: will post]
●    Uploading cover image: older-preview.jpeg
●    Uploaded image blob: bafkreiabc
\x1b[32m◇\x1b[0m  Updated: at://did:plc:abc/site.standard.document/older
●    Bluesky post already exists, skipping
●    Uploading cover image: new-preview.jpeg
●    Uploaded image blob: bafkreixyz
◇  Created: at://did:plc:abc/site.standard.document/new
●    Updated frontmatter in new.md
●    Created Bluesky post: at://did:plc:abc/app.bsky.feed.post/new
●  Published: 1
●  Updated: 1
●  Bluesky posts: 1`;

test('accepts a confirmed no-op or one cover per published document', () => {
  assert.equal(checkSequoiaPublish('◆  All posts are up to date. Nothing to publish.'), 0);
  assert.equal(checkSequoiaPublish(publish), 2);
});

test('a document write alone does not prove its cover was uploaded', () => {
  for (const cid of ['bafkreiabc', 'bafkreixyz']) {
    assert.throws(() => checkSequoiaPublish(publish.replace(cid, 'undefined')), /Missing cover/);
  }
  assert.throws(
    () => checkSequoiaPublish(publish.replace('◇  Created:', 'Uploaded image blob: bafkreixyz\nCreated:')),
    /Unmatched/
  );
});

test('rejects failure messages even with successful totals', () => {
  assert.throws(
    () =>
      checkSequoiaPublish(
        'Error parsing x.md: Could not parse frontmatter\n◆  All posts are up to date. Nothing to publish.'
      ),
    /reported an error/
  );
  for (const failure of [
    '▲  Cover image not found: old.jpeg',
    'Error uploading image old.jpeg: unavailable',
    '◇  Error publishing "old.md"',
    '▲  Errors: 1',
    '▲    Failed to create Bluesky post: unavailable'
  ]) {
    assert.throws(() => checkSequoiaPublish(`${publish}\n${failure}`), /reported an error/);
  }
});

test('rejects incomplete logs, mismatched totals and unconfirmed Bluesky references', () => {
  for (const log of [
    '',
    '0 posts to publish:',
    'Dry run complete. No changes made.',
    publish.split('●  Published:')[0],
    publish.replace('2 posts', '3 posts'),
    publish.replace('Updated: 1', 'Updated: 0'),
    publish.replace('Bluesky post already exists, skipping', '')
  ])
    assert.throws(() => checkSequoiaPublish(log));
});

test('validation errors never echo unexpected URLs or document records', () => {
  const dry = [
    '1 posts to publish:',
    '+ New (new post) [bsky: will post]',
    'https://other.invalid/?token=secret',
    'Dry run complete. No changes made.'
  ].join('\n');
  assert.throws(
    () => checkDryRun(dry, [{path: '/blog/new'}], 'https://example.invalid'),
    {message: 'Unexpected Sequoia URL.'}
  );
  const missing = '1 posts to publish:\nUpdated: at://unknown/site.standard.document/secret';
  assert.throws(() => checkSequoiaPublish(missing), {message: 'Missing cover upload confirmation.'});
});
