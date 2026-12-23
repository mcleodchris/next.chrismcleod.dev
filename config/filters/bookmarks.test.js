import test from 'node:test';
import assert from 'node:assert/strict';
import {bookmarkData, postIndex, references} from './archive.js';
import {bookmarkIndex} from './bookmarks.js';

const origin = 'https://example.org';
const url = 'https://example.com/article?view=all#part';
const day = number => new Date(Date.UTC(2025, 0, number));
const post = (slug, date, templateContent = '') => ({
  url: '/blog/' + slug + '/',
  date: day(date),
  templateContent
});
const bookmark = (date, followUp) => ({
  inputPath: 'sample.md',
  url: '/bookmarks/sample-' + date + '/',
  date: day(date),
  data: {bookmarkOf: url, title: 'Sample', tags: [], followUp},
  templateContent: '<p>My comment.</p>'
});

test('Only later posts citing the exact URL are linked, once each', () => {
  const link = '<a href="' + url + '">Article</a>';
  const citation = post('cites', 3, link + link);
  const posts = [
    post('different', 4, link.replace('#part', '')),
    citation,
    post('same-day', 2, link),
    post('early', 1, link)
  ];
  const index = bookmarkIndex([bookmark(2)], postIndex(posts), references(posts, origin));
  assert.equal(index.byUrl.get('/bookmarks/sample-2/'), index.entries[0]);
  assert.equal(index.featured, undefined);
  assert.deepEqual(index.others[0].related, [citation]);
  assert.deepEqual(index.others[0].linkedIn, [citation]);
});

test('The most recent follow-up wins, even without a citation or reading path', () => {
  const first = post('first', 4);
  const latest = post('latest', 5);
  const links = new Map([[url, new Set([first])]]);
  const index = bookmarkIndex(
    [bookmark(3, {post: 'first', note: 'Earlier'}), bookmark(1, {post: 'latest'})],
    postIndex([latest, first], {example: {slugs: ['first']}}),
    links
  );
  assert.equal(index.featured.followUp.post, latest);
  assert.deepEqual(index.featured.related, [latest, first]);
  assert.deepEqual(index.others[0].related, [first]);
  const {bookmarks} = JSON.parse(bookmarkData(index, origin));
  assert.deepEqual(bookmarks[0].followUp, {
    post: origin + first.url,
    note: 'Earlier',
    readingPath: origin + '/paths/#example'
  });
  assert.deepEqual(bookmarks[1].followUp, {post: origin + latest.url});
  assert.deepEqual(bookmarks[1].linkedIn, [origin + first.url]);
});

test('Invalid follow-ups identify the bookmark to fix', () => {
  const posts = [post('before', 1), post('after', 3)];
  for (const field of [{post: 'missing'}, {post: 'before'}, {post: 'after', note: 42}]) {
    assert.throws(
      () => bookmarkIndex([bookmark(2, field)], postIndex(posts), new Map()),
      /sample\.md: followUp\.(post|note)/
    );
  }
});
