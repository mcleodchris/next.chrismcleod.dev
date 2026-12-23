import assert from 'node:assert/strict';
import {test} from 'node:test';
import {load} from 'cheerio';
import {checkLinks, checkSitemap} from './check-links.js';

function build(pages, sitemap = []) {
  const files = Object.keys(pages);
  return {
    files,
    htmlFiles: files.filter(file => file.endsWith('.html')),
    rel: file => file,
    loadDom: file => load(pages[file]),
    read: () =>
      '<urlset>' +
      sitemap
        .map(path => '<url><loc>https://chrismcleod.dev' + path + '</loc></url>')
        .join('') +
      '</urlset>'
  };
}

const redirect = path => '<meta http-equiv="refresh" content="0; url=' + path + '">';

test('local links follow redirects, including encoded fragments and explicit directory indexes', () => {
  const site = build({
    'index.html': '<a href="https://chrismcleod.dev/old/?v=2#caf%C3%A9">Read</a>',
    'old/index.html': redirect('/new%20page/'),
    'new page/index.html':
      '<p id="café"><a href="../index.html">Home</a><img src="../image.jpg"></p>',
    'image.jpg': ''
  });
  assert.equal(checkLinks(site, []).detail, '3 pages, 0 historical exceptions');
});

test('broken redirects, fragments, images and contact links are diagnosed', () => {
  const problems = checkLinks(
    build({
      'index.html':
        '<a href="#missing">Article</a><img src="photo.png"><a href="mailto:">Email</a>',
      'loop/index.html': redirect('/loop/'),
      'old/index.html': redirect('/gone/')
    }),
    []
  );
  for (const issue of [
    'redirect loop',
    'missing /gone/',
    'missing fragment',
    'missing /photo.png',
    'invalid contact'
  ]) {
    assert.ok(problems.includes(issue), problems);
  }
});

test('historical exceptions apply only to the original link and fail once stale', () => {
  const exceptions = [['/', '/missing/']];
  const page = '<a href="/missing/">Archive</a>';
  assert.match(
    checkLinks(build({'index.html': page, 'post/index.html': page}), exceptions),
    /\/post\/ →/
  );
  assert.match(
    checkLinks(build({'index.html': page, 'missing/index.html': ''}), exceptions),
    /stale exception/
  );
});

test('sitemap requires exactly one entry per indexable canonical page', () => {
  const pages = {
    'index.html': '<link rel="canonical" href="https://chrismcleod.dev/">',
    'old/index.html': redirect('/'),
    '404.html': '<meta name="robots" content="noindex">'
  };
  assert.equal(checkSitemap(build(pages, ['/'])).detail, 1);
  assert.match(checkSitemap(build(pages, ['/', '/', '/old/', '/404.html'])), /3 problem/);
  assert.match(checkSitemap(build(pages, ['/other/'])), /missing \//);
});
