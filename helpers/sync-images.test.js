import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
import {variantUrl} from '../config/images/manifest.js';
import {scanContentUrls} from './image-probe.js';
import {syncImages} from './sync-images.js';

const original = 'https://assets.chrismcleod.dev/chrismcleod.dev/assets/sample.png';
const base = 'https://assets.chrismcleod.dev/chrismcleod.dev/assets/resized/sample-320.';

function record(height, url = original) {
  return {
    original: url,
    metadata: Object.fromEntries(
      ['avif', 'webp', 'jpeg'].map(format => [
        format,
        [{width: 320, height, url: variantUrl(url, 320, format)}]
      ])
    )
  };
}

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'images-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  t.mock.method(console, 'warn', () => {});
  const file = pathToFileURL(join(dir, 'images.json'));
  const manifest = () => JSON.parse(readFileSync(file, 'utf8')).images;
  return {
    sync: options => syncImages(file, {contentUrls: [original], ...options}),
    read: () => manifest()[original],
    manifest
  };
}

test('scan public sources without exposing previews, likes or originals of resized URLs', t => {
  const dir = mkdtempSync(join(tmpdir(), 'image-sources-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  for (const folder of ['pages/preview', 'posts', '_data', 'likes']) {
    mkdirSync(join(dir, folder), {recursive: true});
  }
  const second = original.replace('sample', 'second');
  writeFileSync(join(dir, 'posts/post.md'), `![Photo](${original})`);
  writeFileSync(join(dir, 'pages/home.njk'), `<img src="${original}">`);
  writeFileSync(
    join(dir, '_data/meta.js'),
    `export default {cover: '${second}', avatar: '${base}jpeg'}`
  );
  writeFileSync(
    join(dir, 'pages/preview/proof.njk'),
    original.replace('sample', 'proof')
  );
  writeFileSync(join(dir, 'likes/like.md'), original.replace('sample', 'like'));
  assert.deepEqual(scanContentUrls(dir), [original, second]);
});

test('unlisted uploads still prevent filename collisions without entering the manifest or logs', async t => {
  const {sync, read, manifest} = fixture(t);
  const other = original.replace('assets/sample.png', 'private/sample.jpg');
  let uploads = [record(160), record(180, other)];
  const options = {origin: 'https://example.test', token: 'fixture'};
  t.mock.method(globalThis, 'fetch', async () => Response.json(uploads));

  // Start with an old snapshot that listed both originals, then remove one reference.
  await sync({...options, contentUrls: [original, other]});
  assert.equal(Object.keys(manifest()).length, 2);
  const result = await sync(options);
  assert.equal(result.mage, 2);
  assert.deepEqual(result.colliding, [original]);
  assert.deepEqual(Object.keys(manifest()), [original]);
  assert.deepEqual(read().variants, {});
  assert.equal((await sync(options)).updated, false);
  assert.equal((await sync()).updated, false);

  uploads = [record(160), {original: other, metadata: {}}];
  assert.equal((await sync(options)).updated, false);
  uploads = [record(160)];
  assert.equal((await sync(options)).updated, true);
  assert.deepEqual(read().variants.jpeg, [320]);
  await sync({...options, contentUrls: []});
  assert.deepEqual(manifest(), {});
});

test('a probed image regains variants only after Mage confirms the collision is gone', async t => {
  const {sync, read, manifest} = fixture(t);
  const options = {origin: 'https://example.test', token: 'fixture'};
  const image = await sharp({
    create: {width: 320, height: 160, channels: 3, background: 'white'}
  })
    .png()
    .toBuffer();
  let uploads = [
    record(160, original.replace('assets/sample.png', 'private/sample.jpg'))
  ];
  t.mock.method(globalThis, 'fetch', async (url, {method}) => {
    if (url === 'https://example.test/images/list') return Response.json(uploads);
    if (method === 'GET') return new Response(image);
    return new Response(null, {status: url === base + 'jpeg' ? 200 : 404});
  });
  assert.deepEqual((await sync(options)).colliding, [original]);
  assert.deepEqual(read().variants, {});
  assert.equal((await sync({reprobe: true})).updated, false);
  uploads = [];
  assert.equal((await sync({...options, reprobe: true})).updated, false);
  uploads = [record(160, original.replace('sample', 'different'))];
  assert.equal((await sync(options)).probed, 1);
  assert.deepEqual(read().variants.jpeg, [320]);
  assert.deepEqual(Object.keys(manifest()), [original]);
  assert.equal((await sync(options)).updated, false);
});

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
