import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import Eleventy from '@11ty/eleventy';
import {compiledAsset, registerAssets} from './compiled.js';

const hash = content => createHash('sha256').update(content).digest('hex').slice(0, 12);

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
  assert.equal(url, `/assets/css/example.${hash(content)}.css`);
  css.reset();
  assert.equal(await css.url(), url);
  bytes = 'body{color:red}';
  css.reset();
  assert.notEqual(await css.url(), url);
  assert.equal(await css.content(), bytes);
});

test('Eleventy emits the linked filenames and inline CSS across edits and reverts', async () => {
  let css, js;
  const site = new Eleventy({
    configPath: [],
    input: 'config/assets',
    runMode: 'watch',
    config(config) {
      registerAssets(config, {
        style: compiledAsset('./src/assets/css/design.css', async () => css),
        script: compiledAsset('./src/assets/scripts/design.js', async () => js)
      });
      config.addTemplate(
        'sample.njk',
        `<link href="{% assetUrl 'style' %}"><script src="{% assetUrl 'script' %}"></script><style>{% siteCss %}</style>`
      );
    }
  });

  for ([css, js] of [
    ['body{}', 'init()'],
    ['p{}', 'init()'],
    ['p{}', 'update()'],
    ['body{}', 'init()']
  ]) {
    const output = new Map((await site.toJSON()).map(page => [page.url, page.content]));
    const style = `/assets/css/design.${hash(css)}.css`;
    const script = `/assets/scripts/design.${hash(js)}.js`;
    assert.deepEqual(output, new Map([
      [style, css],
      [script, js],
      ['/sample/', `<link href="${style}"><script src="${script}"></script><style>${css}</style>`]
    ]));
  }
});
