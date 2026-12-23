import assert from 'node:assert/strict';
import {load} from 'cheerio';
import {getMastodonLength} from '../config/filters/mastodonCounter.js';

const graphemes = new Intl.Segmenter('en');
const length = text => [...graphemes.segment(text)].length;

function checkXml(read, path, items, legacy = false) {
  const xml = load(read(path), {xml: true});
  if (xml('feed').length) {
    const home = xml('feed > link:not([rel])').attr('href');
    const self = new URL(path, home).href;
    assert.equal(xml('feed > link[rel=self]').attr('href'), self, path);
    assert.equal(xml('feed > id').text(), legacy ? new URL('/', self).href : self, path);
  }
  const entries = xml('entry, item');
  assert.equal(entries.length, items.length, path);
  entries.each((i, node) => {
    const item = items[i];
    const entry = xml(node);
    const label = path + ' ' + item.id;
    const link = entry.find('link');
    const destination = legacy && item.external_url ? item.external_url : item.url;
    assert.equal(entry.find('title').text(), item.title, label);
    assert.equal(entry.find('id, guid').text(), item.url, label);
    assert.equal(link.attr('href') ?? link.text(), destination, label);
    const date = entry.find('updated, pubDate').text();
    assert.equal(
      Math.floor(Date.parse(date) / 1000),
      Math.floor(Date.parse(item.date_published) / 1000),
      label
    );

    // Check the HTML a reader receives after XML decoding.
    const body = entry.find('content, description').text();
    if (!item.external_url) return assert.equal(body, item.content_html, label);
    assert.ok(body.startsWith(item.content_html), label);
    const footer = body.slice(item.content_html.length);
    assert.doesNotMatch(footer, /<p>\s*<p>/, label);
    const saved = load(footer, null, false)('p a').first();
    assert.equal(saved.attr('href'), item.external_url, label);
    assert.equal(saved.text(), item.title, label);
  });
}

/** Compare the public feeds against the independent archive and listing order. */
export function checkFeeds(read, {posts, bookmarks, notes}) {
  const streams = {
    blog: posts.map(post => post.url).slice(0, 24),
    bookmarks: bookmarks.map(bookmark => bookmark.permalink).slice(0, 50),
    notes: [...notes].slice(0, 50)
  };
  for (const [key, urls] of Object.entries(streams)) {
    const path = '/follow/' + key + '/feed.';
    const {items, home_page_url} = JSON.parse(read(path + 'json'));
    assert.equal(items.length, urls.length, path);
    for (const [i, item] of items.entries()) {
      assert.equal(item.url, new URL(urls[i], home_page_url).href);
      assert.equal(new URL(item.id, home_page_url).href, item.url);
      if (key === 'bookmarks') {
        assert.equal(item.external_url, bookmarks[i].url);
        assert.ok(URL.canParse(item.external_url), item.id);
      }
      const html = load(item.content_html, null, false);
      for (const {attribs} of html('a[href], img[src]')) {
        const url = attribs.href ?? attribs.src;
        assert.ok(URL.canParse(url), `${item.id}: relative feed URL ${url}`);
      }
      for (const {attribs} of html(
        'a.heading-anchor, .footnote-ref a, a.footnote-backref'
      )) {
        assert.ok(attribs.href.startsWith(item.url + '#'), attribs.href);
      }
      assert.ok(length(item._posse.bsky_text) <= 295, item.id);
      assert.ok(length(getMastodonLength(item._posse.masto_text)) <= 500, item.id);
    }
    checkXml(read, path + 'atom', items);
    checkXml(read, path + 'rss', items);
    if (key === 'blog') checkXml(read, '/feed.xml', items, true);
    if (key === 'bookmarks')
      checkXml(read, '/bookmarks/feed.xml', items.slice(0, 24), true);
  }
}
