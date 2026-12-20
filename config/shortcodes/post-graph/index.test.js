import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import postGraph from './index.js';

test('graphs count distinct local days, newest year first, and include leap day', () => {
  const posts = [
    new Date(2023, 0, 1),
    new Date(2024, 0, 1),
    new Date(2024, 1, 29),
    new Date(2024, 1, 29, 17),
    new Date(2024, 11, 31)
  ].map(date => ({ date }));
  const $ = load(postGraph(posts));
  assert.deepEqual($('.epg__year').map((_, el) => $(el).text()).get(), ['2024', '2023']);
  assert.equal($('svg').first().attr('aria-label'), '3 days with posts in 2024');
  assert.equal($('.epg__hasPost').first().attr('d'), 'M0 0h1v1h-1ZM8 3h1v1h-1ZM52 1h1v1h-1Z');
  assert.equal($('.epg__hasPost').last().attr('d'), 'M0 6h1v1h-1Z');
  assert.equal($('svg path').length, 6);
});

test('a leap year starting on Sunday has a 54th column for the last Monday', () => {
  const $ = load(postGraph([{ date: new Date(2012, 11, 31) }]));
  assert.equal($('svg').attr('viewBox'), '0 0 54 7');
  assert.equal($('.epg__hasPost').attr('d'), 'M53 0h1v1h-1Z');
  assert.equal($('svg').attr('aria-label'), '1 day with posts in 2012');
});
