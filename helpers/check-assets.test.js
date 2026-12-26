import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {builtSite} from './built-site.js';
import {compiledAssets, invalidAssetReferences} from './check-assets.js';

const css = '/assets/css/design.7c98040a5416.css';
const js = '/assets/scripts/design.c38ba39cea63.js';

function build(t) {
  const dir = mkdtempSync(join(tmpdir(), 'check-assets-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  function write(path, body) {
    const file = join(dir, path);
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, body);
  }
  write(css, 'body{}');
  write(js, 'init()');
  return {dir, write};
}

test('every compiled asset must have a unique filename matching its final bytes', t => {
  for (const [name, body, error] of [
    ['/assets/css/design.css', 'body{}', /Invalid asset filename/],
    ['/assets/scripts/design.1234.js', 'init()', /Invalid asset filename/],
    [js, 'changed()', /Incorrect content hash/],
    ['/assets/css/design.806db221261e.css', 'p{}', /Multiple versions/]
  ]) {
    const {dir, write} = build(t);
    write(name, body);
    assert.throws(() => compiledAssets(dir), error);
  }
});

test('links, script tags and imports must use the exact current filename', t => {
  const {dir, write} = build(t);
  write('/index.html', `<link href="${css}"><script src="${js}"></script>
    <link href="/favicon.svg?v=123"><script src="/pagefind/pagefind.js"></script>
    <code>&lt;link href="/assets/css/example.css"&gt;</code>
    <script src="https://elsewhere.example/assets/scripts/design.js"></script>`);
  write('/stale.html', `<link href='/assets/css/design.css?v=7c98040a5416'>
    <link href="https://chrismcleod.dev${css}?v=old">
    <script src="assets/scripts/missing.js"></script>
    <script src = "${js}?v=old"></script><script>import( "/assets/scripts/old.js" )</script>`);
  assert.deepEqual(invalidAssetReferences(builtSite(dir), compiledAssets(dir)), [
    'stale.html: /assets/css/design.css?v=7c98040a5416',
    `stale.html: https://chrismcleod.dev${css}?v=old`,
    'stale.html: assets/scripts/missing.js',
    `stale.html: ${js}?v=old`,
    'stale.html: /assets/scripts/old.js'
  ]);
});
