import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from 'cheerio';
import { markdownLib } from './markdown.js';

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
