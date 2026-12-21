import assert from 'node:assert/strict';
import test from 'node:test';
import {references} from './archive.js';
import {noteLinks} from './note-links.js';
import {markdownLib} from '../config/plugins/markdown.js';

const origin = 'https://example.org';
const article = 'https://elsewhere.example/page?v=1#part';
const day = 86400000;
const page = (url, offset, html = '') => ({
  url,
  date: new Date(Date.UTC(2025, 0, 1) + offset * day),
  templateContent: html,
  data: {title: url}
});
const link = href => `<a href="${href}">Example</a>`;
const index = (posts, allNotes, allBookmarks = []) =>
  noteLinks(
    {posts, allNotes, allBookmarks},
    origin,
    {2024: []},
    references(posts, origin)
  );

test('bare domains in older Markdown still connect notes to posts', () => {
  const post = page('/blog/story/', 0, markdownLib.render('Listening on Last.fm'));
  const note = page('/notes/1/', 1, markdownLib.render('Back on Last.fm.'));
  const {byNote, byPage} = index([post], [note]);
  assert.equal(byNote.get(note.url).url, post.url);
  assert.equal(byPage.get(post.url)[0].url, note.url);
});

test('Direct links work across years and take precedence over shared links', () => {
  const post = page('/blog/direct/', 0);
  const other = page('/blog/other/', 400, link(article));
  const note = page('/notes/1/', 401, link(article) + link('/blog/direct/#heading'));
  const {byNote, byPage} = index([post, other], [note]);
  assert.equal(byNote.get(note.url).url, post.url);
  assert.equal(byPage.get(post.url)[0].url, note.url);
  assert.ok(!byPage.has(other.url));
});

test('Shared references are exact, unique and within six weeks in either direction', () => {
  const post = page('/blog/story/', 0, link(article) + link(article));
  const first = page('/notes/first/', -42, '<p>One</p>\n<p>' + link(article) + '</p>');
  const last = page('/notes/last/', 42, link(article) + link(article));
  const {byNote, byPage} = index(
    [post],
    [
      last,
      first,
      page('/notes/late/', 43, link(article)),
      page('/notes/early/', -43, link(article)),
      page('/notes/different/', 4, link(article.replace('#part', '')))
    ]
  );
  assert.equal(byNote.size, 2);
  assert.equal(byNote.get(last.url).label, 'Also linked in');
  const matches = byPage.get(post.url);
  assert.deepEqual(
    matches.map(note => note.url),
    [first.url, last.url]
  );
  assert.equal(matches[0].text, 'One\nExample');
});

test('Ambiguous references and unrelated notes leave both sides empty', () => {
  const posts = [
    page('/blog/one/', 0, link(article) + link(article + 'a')),
    page('/blog/two/', 0, link(article) + link(article + 'b'))
  ];
  const {byNote, byPage} = index(posts, [
    page('/notes/1/', 1, link(article)),
    page('/notes/2/', 1, link(article + 'a') + link(article + 'b')),
    page('/notes/3/', 1, 'Same topic, no link'),
    page('/notes/4/', 1, link('/paintslam/1800/'))
  ]);
  assert.equal(byNote.size, 0);
  assert.equal(byPage.size, 0);
});

test('A post can explicitly cite a note, including by a relative link', () => {
  const post = page(
    '/blog/cites/',
    200,
    link('/notes/1/#top') + link(origin + '/notes/1/')
  );
  const {byNote, byPage} = index([post], [page('/notes/1/', 0, '<p>Hello!</p>')]);
  assert.equal(byNote.get('/notes/1/').label, 'Mentioned in');
  assert.equal(byPage.get(post.url).length, 1);
});

test('Notes also link both ways with existing painting logs and bookmarks', () => {
  const bookmark = page('/bookmarks/one/', 0);
  bookmark.data.bookmarkOf = article;
  const {byNote, byPage} = index(
    [],
    [
      page('/notes/1/', 5, link(origin + '/paintslam/2024/')),
      page('/notes/2/', 6, link(article))
    ],
    [bookmark]
  );
  assert.equal(byNote.get('/notes/1/').title, 'Paintslam 2024');
  assert.equal(byPage.get('/paintslam/2024/')[0].url, '/notes/1/');
  assert.equal(byNote.get('/notes/2/').url, bookmark.url);
  assert.equal(byPage.get(bookmark.url)[0].url, '/notes/2/');
});
