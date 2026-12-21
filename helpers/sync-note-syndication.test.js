import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {mergeCopies, syncCopies} from './sync-note-syndication.js';

const path = '/notes/202612211544/';
const url = 'https://chrismcleod.dev' + path;
const mastodon = {
  url,
  destination: 'mastodon',
  syndicationUrl: 'https://social.lol/@chrisplusplus/12345'
};
const bluesky = {
  url,
  destination: 'bluesky',
  syndicationUrl: 'https://bsky.app/profile/chrismcleod.dev/post/3testnote0001'
};

test('network copies arrive independently, including a later successful retry', () => {
  const one = mergeCopies({}, [bluesky]);
  const both = mergeCopies(one, [mastodon]);
  assert.deepEqual(one, {[path]: {Bluesky: bluesky.syndicationUrl}});
  assert.deepEqual(both[path], {
    Mastodon: mastodon.syndicationUrl,
    Bluesky: bluesky.syndicationUrl
  });
  assert.deepEqual(mergeCopies(both, [mastodon, bluesky]), both);
  assert.deepEqual(mergeCopies(both, []), both);
  const did = bluesky.syndicationUrl.replace(
    'chrismcleod.dev',
    'did:plc:fcewtyqycu5qlt26tnbnan6h'
  );
  assert.equal(mergeCopies({}, [{...bluesky, syndicationUrl: did}])[path].Bluesky, did);
});

test('only canonical notes and direct links to the matching accounts qualify', () => {
  for (const invalid of [
    {url: 'https://example.org' + path},
    {url: 'https://chrismcleod.dev/blog/example/'},
    {url: url + '#fragment'},
    {destination: 'bluesky'},
    {destination: 'other'},
    {syndicationUrl: 'https://social.lol/@chrisplusplus'},
    {syndicationUrl: 'https://social.lol/@other/12345'},
    {syndicationUrl: 'https://social.lol/@chrisplusplus/12345?private=1'},
    {syndicationUrl: 'javascript:alert(1)'},
    {
      destination: 'bluesky',
      syndicationUrl: 'https://bsky.app/profile/other.dev/post/3testnote0001'
    }
  ]) {
    assert.throws(() => mergeCopies({}, [{...mastodon, ...invalid}]), /Invalid note/);
  }
});

test('one authenticated Mage read updates the snapshot and failures preserve it', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'note-copies-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const file = pathToFileURL(join(dir, 'snapshot.json'));
  writeFileSync(file, '{}\n');
  let response = Response.json([mastodon]);
  const request = t.mock.method(globalThis, 'fetch', async () => response);
  const sync = () => syncCopies(file, 'https://mage.example', 'test-token');
  await sync();
  assert.equal(request.mock.callCount(), 1);
  const [endpoint, options] = request.mock.calls[0].arguments;
  assert.equal(endpoint.href, 'https://mage.example/notes/syndication');
  assert.equal(options.headers.Authorization, 'Bearer test-token');
  assert.equal(options.redirect, 'error');
  const saved = readFileSync(file, 'utf8');
  assert.deepEqual(JSON.parse(saved), {[path]: {Mastodon: mastodon.syndicationUrl}});
  for (response of [
    new Response(null, {status: 404}),
    new Response('not JSON'),
    Response.json({}),
    Response.json([bluesky, {...mastodon, syndicationUrl: null}])
  ]) {
    await assert.rejects(sync());
    assert.equal(readFileSync(file, 'utf8'), saved);
  }
});
