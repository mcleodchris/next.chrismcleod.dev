import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledAsset, registerAssets } from './compiled.js';

test('a build compiles once and only changed bytes invalidate an asset URL', async () => {
  let builds = 0;
  let bytes = 'body{}';
  const css = compiledAsset('./src/assets/css/example.css', async () => {
    builds++;
    return bytes;
  });
  const [url, content] = await Promise.all([css.url(), css.content()]);
  assert.equal(builds, 1);
  assert.equal(content, bytes);
  assert.match(url, /^\/assets\/css\/example\.css\?v=[a-f0-9]{12}$/);
  css.reset();
  assert.equal(await css.url(), url);
  bytes = 'body{color:red}';
  css.reset();
  assert.notEqual(await css.url(), url);
  assert.equal(await css.content(), bytes);
});

test('the template shortcodes use the same bytes and URLs as the public assets', async () => {
  const files = new Map();
  const shortcodes = {};
  registerAssets({
    on() {},
    addTemplate(name, render, data) {
      files.set(data.permalink, render);
    },
    addShortcode(name, fn) {
      shortcodes[name] = fn;
    }
  }, {
    style: compiledAsset('./src/assets/css/design.css', async () => 'body{}'),
    script: compiledAsset('./src/assets/scripts/design.js', async () => 'init()')
  });
  assert.equal(await shortcodes.siteCss(), await files.get('/assets/css/design.css')());
  const url = await shortcodes.assetUrl('script');
  assert.match(url, /^\/assets\/scripts\/design\.js\?v=[a-f0-9]{12}$/);
  assert.equal(await files.get(url.split('?')[0])(), 'init()');
});
