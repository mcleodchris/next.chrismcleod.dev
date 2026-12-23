import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeBlueskyText, makeTootText} from './posse.js';
import meta from '../../src/_data/meta.js';

const count = text => [...new Intl.Segmenter('en').segment(text)].length;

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

test('Bluesky counts the actual embedded link and permalink, Mastodon weights URLs', () => {
  const permalink = '/notes/202612211544/';
  const article =
    'https://chrismcleod.dev/blog/installing-arch-linux-with-secure-boot-on-a-microsoft-surface-laptop-studio/';
  const content = `<p>Successfully managed to get my laptop working again, thanks to <a href="${article}">a guide I wrote last year</a>.</p>
    <p>Hooray for blogging stuff we’ll know we’ll need in the future!</p>`;
  const note = {layout: 'note', permalink, content};
  const mastodon = makeTootText(note);
  const bluesky = makeBlueskyText(note);
  assert.equal(count(mastodon), 308);
  assert.ok(count(bluesky) <= 295);
  for (const text of [mastodon, bluesky]) {
    assert.ok(text.includes(article));
    assert.ok(text.endsWith('\n\n📌 ' + meta.url + permalink));
  }
});

test('Bluesky counts the entire suffix even when there are no inline links', () => {
  const note = {
    layout: 'note',
    permalink: '/notes/202512281435/',
    content:
      'Back on Arch (BTW) for my main desktop. Bazzite is cool and all, but it never felt “comfy” as a multi-purpose OS. Whatever Arch glitch prevented me playing games a couple of months ago is fixed. The whole reinstall was pleasingly quick and painless.'
  };
  assert.equal(count(makeTootText(note)), 296);
  assert.ok(count(makeBlueskyText(note)) <= 295);
  const pin = '\n\n📌 ' + meta.url + note.permalink;
  const emoji = '👩🏽‍💻';
  const content = emoji.repeat(295 - count(pin));
  assert.equal(makeBlueskyText({...note, content}), content + pin);
  assert.equal(
    makeBlueskyText({...note, content: content + emoji}),
    emoji.repeat(294 - count(pin)) + '…' + pin
  );
});

test('an oversized URL remains intact or gives way to the local URL', () => {
  const bookmark = 'https://example.org/' + 'a'.repeat(350);
  const title = 'Example';
  const post = {layout: 'bookmark', title, bookmark, permalink: '/bookmarks/example/'};
  assert.equal(makeTootText(post), '🔗 Example ' + bookmark);
  assert.equal(makeBlueskyText(post), '🔗 Example ' + meta.url + post.permalink);
  const note = {
    layout: 'note',
    permalink: '/notes/202512281435/',
    content: `Read ${bookmark}`
  };
  assert.equal(makeBlueskyText(note), 'Read…\n\n📌 ' + meta.url + note.permalink);
  for (const layout of ['post', 'bookmark']) {
    const text = makeBlueskyText({...post, layout, title: 'x'.repeat(350)});
    assert.equal(count(text), 295);
    assert.ok(text.endsWith('… ' + meta.url + post.permalink));
  }
});

test('links with punctuation and HTML text are decoded once', () => {
  const link = 'https://example.org/a_b?x=1&amp;y=2';
  const content = `<p>Read &lt;news&gt; &amp; <a href="${link}">${link}</a></p>`;
  const note = {layout: 'note', content, permalink: '/notes/202612211544/'};
  assert.equal(
    makeBlueskyText(note),
    'Read <news> & https://example.org/a_b?x=1&y=2\n\n📌 ' + meta.url + note.permalink
  );
});
