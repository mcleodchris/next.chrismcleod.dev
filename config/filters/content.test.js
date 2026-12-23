import assert from 'node:assert/strict';
import test from 'node:test';
import {formerUrls} from '../identity/redirects.js';
import {postIndex, references} from './archive.js';
import content from './content.js';

const origin = 'https://example.org';
function page(url, title, links = [], redirectFrom) {
  return {
    date: new Date('2025-06-01T00:00Z'),
    inputPath: './src' + url + 'example.md',
    url,
    data: {title, redirectFrom},
    templateContent: links.map(href => `<a href="${href}">Link</a>`).join('')
  };
}

test('citations resolve Former URLs and Sequoia paths once, skipping self-links', () => {
  const target = page('/blog/hey-👋/', 'Hey 👋', [], '/2001/hey-%f0%9f%91%8b/');
  target.inputPath = './src/posts/target.md';
  const external = 'https://elsewhere.org/story?part=1#next';
  const source = page(
    '/blog/source/',
    'Source',
    [
      '/2001/hey-👋',
      '/ancient/index.html?ref=one#two',
      '../hey-%F0%9F%91%8B/',
      origin + '/previous/',
      '#here',
      external
    ],
    '/previous/'
  );
  const viaSequoia = page('/blog/another/', 'Another', ['/blog/hey-/']);
  const posts = [viaSequoia, source, target];
  const {resolve} = formerUrls(posts, {
    '/ancient/': '/2001/hey-%F0%9F%91%8B/',
    '/previous/': target.url
  });
  assert.equal(resolve('/ancient/index.html'), target.url);
  assert.equal(resolve('/2001/hey-👋'), target.url);
  assert.equal(resolve('/previous/'), source.url);
  const links = references(posts, origin, resolve);
  assert.deepEqual([...links.get(target.url)], [viaSequoia, source]);
  assert.ok(!links.has(source.url));
  assert.ok(!links.has(origin + '/previous/'));
  assert.deepEqual([...links.get(external)], [source]);
  assert.ok(!links.has(external.split('#')[0]));
});

test('a Former URL cannot mask a current Unicode URL or loop forever', () => {
  const current = page('/blog/👋/', 'Wave');
  const {redirects, resolve} = formerUrls([current], {
    '/blog/%F0%9F%91%8B/': '/obsolete/',
    '/one/': '/two/',
    '/two/': '/one/'
  });
  assert.equal(redirects.length, 2);
  assert.equal(resolve('/blog/%f0%9f%91%8b/'), current.url);
  assert.throws(() => resolve('/one/'), /Redirect loop/);
});

test('reading paths retain editorial order independently of adjacent Posts', () => {
  const first = page('/blog/first/', 'First');
  const second = page('/blog/second/', 'Second');
  const last = page('/blog/last/', 'Last');
  const posts = [last, second, first];
  const {byUrl, paths} = postIndex(posts, {
    main: {slugs: ['first', 'last']},
    other: {slugs: ['first', 'second']}
  });
  const entry = byUrl.get(first.url);
  assert.equal(entry.newer, second);
  assert.equal(entry.older, undefined);
  assert.equal(entry.path, paths[0]);
  assert.equal(entry.position, 1);
  assert.equal(entry.following, last);
  assert.equal(byUrl.get(last.url).older, second);
  assert.equal(byUrl.get(second.url).path, paths[1]);
  assert.throws(() => postIndex(posts, {main: {slugs: ['removed']}}), /main.*removed/);
});

test('a rebuild drops old paths, citations, Bookmark and Note lookups', () => {
  const filters = {};
  const events = {};
  content({
    addFilter(name, filter) {
      filters[name] = filter;
    },
    on(name, listener) {
      events[name] = listener;
    }
  });
  const a = page('/blog/a/', 'A');
  const b = page('/blog/b/', 'B', ['/old/']);
  const note = page('/notes/202506010000/', 'Note', ['/old/']);
  const bookmark = page('/bookmarks/read/', 'Read');
  bookmark.data.bookmarkOf = 'https://elsewhere.org/story';
  const data = {meta: {url: origin}, legacyRedirects: {'/old/': a.url}, hobby: {}};
  const collections = {
    all: [a, b, note, bookmark],
    posts: [a, b],
    allNotes: [note],
    allBookmarks: [bookmark]
  };
  const build = () => filters.contentIndex(collections, data);
  const paths = filters.resolvePaths(collections.posts, {path: {slugs: ['a']}});
  const first = build();
  assert.equal(build(), first);
  assert.equal(first.posts.get(a.url).path, paths[0]);
  assert.deepEqual(first.citedBy(a.url), [b]);
  assert.equal(first.notes.byNote.get(note.url).url, a.url);
  assert.equal(first.bookmarks.byUrl.get(bookmark.url).item, bookmark);

  events['eleventy.before']();
  const renamed = page('/blog/renamed/', 'Renamed');
  collections.all = collections.posts = [renamed];
  collections.allBookmarks = collections.allNotes = [];
  const next = build();
  assert.ok(next.posts.has(renamed.url));
  assert.ok(!next.posts.has(a.url));
  assert.deepEqual(next.citedBy(a.url), []);
  assert.equal(next.notes.byNote.size, 0);
  assert.equal(next.bookmarks.byUrl.size, 0);
});
