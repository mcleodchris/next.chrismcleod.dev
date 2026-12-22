import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { markdownLib } from './markdown.js';

test('responsive images retain the original for the lightbox without loading it inline', () => {
  const original = 'https://assets.chrismcleod.dev/chrismcleod.dev/2023/07/image-8.png';
  const $ = load(markdownLib.render(`![Threads](${original.replace('/07/', '/07//')} "Windows 11")`));
  const image = $('figure picture img');
  assert.equal(image.attr('data-original'), original);
  assert.notEqual(image.attr('src'), original);
  assert.equal(image.attr('loading'), 'lazy');
  assert.equal(image.attr('alt'), 'Threads');
  assert.equal($('figcaption').text(), 'Windows 11');
});

test('only absolute HTTP links open in a new tab, including auto-linked domains', () => {
  const html = markdownLib.render(
    '[Example](https://example.org "Example") Last.fm [Blog](/blog/) [Here](#here) [Email](mailto:me@example.org)'
  );
  const $ = load(html);
  assert.equal($('a').length, 5);
  assert.equal($('a[title="Example"]').attr('href'), 'https://example.org');
  assert.equal($('a[target="_blank"][rel="noopener"]').length, 2);
  assert.equal($('a:not([href^="http"])').filter('[target], [rel]').length, 0);
});
