import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeBlueskyText, makeTootText } from './posse.js';

test('feed summaries decode named and numeric entities even when a bookmark has no note', () => {
  const bookmark = {
    layout: 'bookmark',
    title: 'Marks &amp; Spencer &#x2014; 2026',
    bookmark: 'https://example.org/'
  };
  for (const format of [makeBlueskyText, makeTootText]) {
    assert.equal(format(bookmark), '🔗 Marks & Spencer — 2026 https://example.org/');
  }
});
