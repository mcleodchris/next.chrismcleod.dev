import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compiledAsset } from './assets.js';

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

test('an alternate entry point can publish the same compiled bytes at a different path', async () => {
  const compile = async () => 'body{}';
  const standard = compiledAsset('./src/assets/css/example.css', compile);
  const alternate = compiledAsset('./design/style.css', compile, '/assets/css/design.css');
  assert.equal(await alternate.url(), (await standard.url()).replace('example.css', 'design.css'));
});
