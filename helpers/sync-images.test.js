import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {syncImages} from './sync-images.js';

const original = 'https://assets.chrismcleod.dev/chrismcleod.dev/assets/sample.png';
const base = 'https://assets.chrismcleod.dev/chrismcleod.dev/assets/resized/sample-320.';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'images-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  t.mock.method(console, 'warn', () => {});
  const file = pathToFileURL(join(dir, 'images.json'));
  return {
    sync: options => syncImages(file, {contentUrls: [original], ...options}),
    read: () => JSON.parse(readFileSync(file, 'utf8')).images[original]
  };
}

test('only complete probes replace image variants, including on --reprobe', async t => {
  const {sync, read} = fixture(t);
  const image = await sharp({
    create: {width: 320, height: 160, channels: 3, background: 'white'}
  })
    .png()
    .toBuffer();
  let status = 503;
  let attempts = 0;
  t.mock.method(globalThis, 'fetch', async (url, {method, signal}) => {
    assert.ok(signal instanceof AbortSignal);
    if (method === 'GET') {
      assert.equal(url, original);
      return new Response(image);
    }
    assert.equal(method, 'HEAD');
    attempts++;
    if (status === 'timeout') throw new DOMException('Timed out', 'TimeoutError');
    const response = status ?? (url === base + 'jpeg' ? 200 : 404);
    return new Response(null, {status: response});
  });

  // Downloading the original is insufficient to learn which copies exist.
  assert.match((await sync()).unreachable[0], /HTTP 503/);
  assert.equal(attempts, 2);
  assert.equal(read(), undefined);
  status = null;
  assert.equal((await sync()).probed, 1);
  const good = read();
  assert.deepEqual(good, {
    width: 320,
    height: 160,
    source: 'probe',
    variants: {avif: [], webp: [], jpeg: [320]}
  });
  assert.equal((await sync()).probed, 0);
  assert.equal((await sync({reprobe: true})).updated, false);

  for (status of [503, 'timeout', 429, 403]) {
    attempts = 0;
    const result = await sync({reprobe: true});
    assert.equal(result.updated, false);
    assert.equal(result.unreachable.length, 1);
    assert.equal(attempts, status === 503 || status === 'timeout' ? 2 : 1);
    assert.deepEqual(read(), good);
  }
  status = 410;
  assert.equal((await sync({reprobe: true})).updated, true);
  assert.deepEqual(read().variants.jpeg, []);
  status = null;
  assert.equal((await sync({reprobe: true})).updated, true);
  assert.deepEqual(read(), good);
});

test('an invalid Mage record never replaces a good snapshot', async t => {
  const {sync, read} = fixture(t);
  const refresh = () =>
    sync({origin: 'https://example.test', token: 'fixture', reprobe: true});
  const record = height => ({
    original,
    metadata: Object.fromEntries(
      ['avif', 'webp', 'jpeg'].map(format => [
        format,
        [{width: 320, height, url: base + format}]
      ])
    )
  });
  let response = [record(160)];
  t.mock.method(globalThis, 'fetch', async (url, {signal}) => {
    assert.equal(url, 'https://example.test/images/list');
    assert.ok(signal instanceof AbortSignal);
    return Response.json(response);
  });
  assert.equal((await refresh()).mage, 1);
  const good = read();
  assert.equal(good.height, 160);
  assert.equal(good.source, 'mage');
  const invalid = record(180);
  invalid.metadata.webp[0].url = base + 'jpeg';
  for (response of [
    [],
    [record('150')],
    [record(0)],
    [invalid],
    [{original, metadata: {}}]
  ]) {
    assert.equal((await refresh()).updated, false);
    assert.deepEqual(read(), good);
  }
  response = {};
  await assert.rejects(refresh(), /not an array/);
  assert.deepEqual(read(), good);
  response = [record(180)];
  assert.equal((await refresh()).updated, true);
  assert.equal(read().height, 180);
  assert.equal((await refresh()).updated, false);
});
