import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import Eleventy from '@11ty/eleventy';
import filters from '../config/filters/index.js';

test('sitemap order and modification dates do not depend on checkout times', async () => {
  const site = new Eleventy({
    configPath: [],
    input: 'helpers',
    config(config) {
      filters(config);
      config.addTemplate('sitemap.njk', readFileSync('src/assets/helperfiles/sitemap.njk', 'utf8'));
      config.addTemplate('about.njk', 'Undated');
      config.addTemplate('post.njk', '---\ndate: 2020-01-01\n---\nPost');
    }
  });
  const {content} = (await site.toJSON()).find(page => page.url === '/sitemap.xml');
  assert.match(content, /<loc>\/about\/<\/loc>[\s\S]*<loc>\/post\/<\/loc>/);
  assert.deepEqual(content.match(/<lastmod>.*?<\/lastmod>/g), ['<lastmod>2020-01-01T00:00:00.000Z</lastmod>']);
});
