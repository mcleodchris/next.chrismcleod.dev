import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {test} from 'node:test';
import {deploymentChecks, verifyDeployment} from './check-deployment.js';

const origin = 'https://chrismcleod.dev';
const id = 'abc1234';
const hash = content => createHash('sha256').update(content).digest('hex').slice(0, 12);
const meta = href => `<meta property="og:image" content="${href}">`;
const blogFeed = (cover, slug = 'latest') => JSON.stringify({
  items: [{url: origin + '/blog/' + slug + '/', _posse: {opengraph: origin + cover}}]
});

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'public-check-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const routes = new Map();
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': 'upgrade-insecure-requests; block-all-mixed-content;',
    'Permissions-Policy': 'autoplay=(), camera=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), publickey-credentials-get=()'
  };
  function put(path, body, type = 'text/html') {
    const file = join(dir, path.split('?')[0], path.endsWith('/') ? 'index.html' : '');
    mkdirSync(dirname(file), {recursive: true});
    writeFileSync(file, body);
    routes.set(path, {status: 200, body, headers: {
      'X-Bunny-Deploy': id, 'Content-Type': type, ...(path === '/' && headers)
    }});
  }
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const fallback = `/assets/images/opengraph-default.${hash(jpeg)}.jpg`;
  const cover = `/assets/images/social-preview/latest-preview.${hash(jpeg)}.jpeg`;
  put(fallback, jpeg, 'image/jpeg');
  put(cover, jpeg, 'image/jpeg');
  put('/', meta(origin + fallback));
  put('/notes/202612231612/', 'Note');
  put('/blog/latest/', meta(origin + cover));
  const article = '/blog/installing-arch-linux-with-secure-boot-on-a-microsoft-surface-laptop-studio/';
  put(article, 'Surface Laptop Studio');
  routes.set('/blog/installing-arch-and-omarchy-on-a-microsoft-surface-laptop-studio/', {
    status: 301, headers: {location: origin + article}
  });
  put('/follow/notes/feed.json', JSON.stringify({items: [{url: origin + '/notes/202612231612/'}]}), 'application/feed+json');
  put('/follow/blog/feed.json', blogFeed(cover), 'application/json');
  put('/follow/blog/feed.atom', 'Atom', 'application/atom+xml');
  put('/follow/feeds.opml', 'OPML', 'application/octet-stream');
  put('/.well-known/site.standard.publication', 'at://publication', 'text/plain; charset=utf-8');
  const css = `/assets/css/design.${hash('asset')}.css`;
  const js = `/assets/scripts/design.${hash('init()')}.js`;
  const follow = `/assets/scripts/follow.${hash('follow()')}.js`;
  put(css, 'asset', 'text/css');
  put(js, 'init()', 'application/javascript');
  put(follow, 'follow()', 'text/javascript');
  put('/search/', `<link rel="stylesheet" href="${css}"><script type="module" src="${js}"></script>`);
  put('/pagefind/pagefind-entry.json', '{"languages":{"en-gb":{"hash":"en-gb_abcd"}}}', 'application/json');
  put('/pagefind/pagefind.en-gb_abcd.pf_meta', Buffer.from([255, 0, 1]), 'application/octet-stream');
  put('/404.html', 'missing');
  for (const path of ['/imprint/', '/_redirects', '/warcraft/warcraft.json', '/likes/2024-01-08-6vdaa/', '/likes/2025-05-27-79867/']) {
    routes.set(path, {...routes.get('/404.html'), status: 404, body: 'missing\n'});
  }
  for (const path of ['/feed', '/feed/', '/feed.xml']) {
    routes.set(path, {status: 301, headers: {location: origin + '/follow/blog/feed.atom'}});
  }
  for (const path of ['/.well-known/host-meta', '/.well-known/webfinger?resource=acct:chrismcleod.dev@chrismcleod.dev']) {
    routes.set(path, {status: 302, headers: {location: 'https://fed.brid.gy' + path}});
  }
  routes.set('/wp-json/activitypub/1.0/users/1/inbox', {status: 410});
  routes.set('/_bunny/site.json', {status: 403});
  routes.set('/deploys/abc1234/index.html', {status: 403});
  routes.delete('/404.html');
  const seen = [];
  const delays = [];
  const options = {
    dir, id,
    wait: async ms => delays.push(ms),
    request: async (url, options) => {
      assert.equal(options.redirect, 'manual');
      assert.ok(options.signal instanceof AbortSignal);
      assert.equal(new URL(url).origin, origin);
      const path = url.slice(origin.length);
      seen.push(path);
      const route = routes.get(path);
      return new Response(route.body, route);
    }
  };
  return {options, routes, seen, delays, put, css, js, follow, fallback, cover};
}

test('all public routes match a saved build, including the exact versioned assets and custom 404', async t => {
  const {options, routes, seen, delays} = fixture(t);
  assert.equal(await verifyDeployment(options), routes.size);
  assert.deepEqual(seen.sort(), [...routes.keys()].sort());
  assert.deepEqual(delays, []);
});

test('a new runner verifies the saved checks without a build and rejects a rollback', async t => {
  t.mock.method(console, 'warn', () => {});
  const {options: {dir, ...options}, routes, seen} = fixture(t);
  const plan = JSON.parse(JSON.stringify(deploymentChecks(dir)));
  assert.ok(plan.every(check => !('body' in check)));
  for (const invalid of [undefined, [], plan.slice(1), [...plan, {path: '/', status: 200}],
    [...plan, {...plan[0], path: '@other.example/'}]]) {
    await assert.rejects(verifyDeployment({...options, plan: invalid}), /invalid deployment checks/);
  }
  assert.deepEqual(seen, []);
  assert.equal(await verifyDeployment({...options, plan}), routes.size);
  assert.deepEqual(seen.sort(), [...routes.keys()].sort());
  routes.get('/follow/blog/feed.json').headers['X-Bunny-Deploy'] = 'older';
  await assert.rejects(verifyDeployment({...options, plan}), /verification failed/);
});

test('a stale CDN must serve the entire release in a single passing round', async t => {
  const {options, routes, delays, seen, css} = fixture(t);
  routes.get(css).body = 'old asset';
  const wait = async ms => {
    await options.wait(ms);
    routes.get(css).body = 'asset';
    routes.get('/').headers['X-Bunny-Deploy'] = delays.length === 1 ? 'stale' : id;
  };
  await verifyDeployment({...options, wait});
  assert.deepEqual(delays, [5000, 10000]);
  assert.equal(seen.length, 3 * routes.size);
});

test('a stale page-specific script blocks delivery even when the main bundles match', async t => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const {options: {dir, ...options}, routes, follow} = fixture(t);
  const plan = JSON.parse(JSON.stringify(deploymentChecks(dir)));
  routes.get(follow).body = 'old code';
  await assert.rejects(verifyDeployment({...options, plan}), /verification failed/);
  assert.ok(warnings.mock.calls[0].arguments[0].includes(follow + ' — body differs'));
});

test('both social JPEGs must have the expected public bytes and MIME type', async t => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const {options, routes, fallback, cover} = fixture(t);
  routes.get(cover).body = 'old cover';
  routes.get(fallback).headers['Content-Type'] = 'application/octet-stream';
  await assert.rejects(verifyDeployment(options), /verification failed/);
  const log = warnings.mock.calls[0].arguments[0];
  assert.ok(log.includes(cover + ' — body differs'));
  assert.ok(log.includes(fallback + ' — expected image/jpeg'));
});

test('unsafe, stale or inconsistent cover URLs fail before any request', async t => {
  const {options, put, seen, fallback, cover} = fixture(t);
  for (const href of [
    'https://elsewhere.example' + cover, 'https://user@chrismcleod.dev' + cover,
    origin + cover + '?v=old', origin + cover + '#old', origin + fallback,
    origin + cover.replace('latest', 'another'), origin + cover.replace('latest', '..%2flatest')
  ]) {
    put('/blog/latest/', meta(href));
    await assert.rejects(verifyDeployment(options), /hashed local og:image/);
  }
  put('/blog/latest/', meta(origin + cover));
  put('/follow/blog/feed.json', blogFeed(fallback));
  await assert.rejects(verifyDeployment(options), /differs between the article and JSON feed/);
  put('/follow/blog/feed.json', blogFeed(cover));
  put(fallback, 'altered JPEG');
  await assert.rejects(verifyDeployment(options), /Incorrect content hash/);
  assert.deepEqual(seen, []);
});

test('a Unicode Post slug produces an encoded request path for the same JPEG', t => {
  const {options, put, routes, cover} = fixture(t);
  const slug = 'hey-👋🏻-goodbye';
  const unicode = cover.replace('latest', slug);
  put(unicode, routes.get(cover).body, 'image/jpeg');
  put('/blog/' + slug + '/', meta(origin + unicode));
  put('/follow/blog/feed.json', blogFeed(unicode, slug));
  assert.ok(deploymentChecks(options.dir).some(check => check.path === encodeURI(unicode)));
});

test('old query URLs and modified local assets fail before the first public request', async t => {
  const {options, seen, put, css, js} = fixture(t);
  const search = (href, src) => put('/search/', `<link rel="stylesheet" href="${href}"><script type="module" src="${src}"></script>`);
  search(`/assets/css/design.css?v=${css.split('.')[1]}`, js);
  await assert.rejects(verifyDeployment(options), /missing the current design.css/);
  search(css, `${js}?v=stale`);
  await assert.rejects(verifyDeployment(options), /missing the current design.js/);
  search(css, js);
  put(js, 'changed');
  await assert.rejects(verifyDeployment(options), /Incorrect content hash/);
  assert.deepEqual(seen, []);
});

test('wrong public responses block delivery even with a valid deploy ID', async t => {
  const warnings = t.mock.method(console, 'warn', () => {});
  const {routes, options, delays} = fixture(t);
  routes.get('/notes/202612231612/').body = 'old Note';
  routes.get('/follow/notes/feed.json').headers['Content-Type'] = 'text/html';
  routes.get('/.well-known/site.standard.publication').headers['Content-Type'] = 'application/octet-stream';
  routes.get('/feed/').headers.location = 'https://unexpected.example/';
  routes.get('/').headers['X-Frame-Options'] = 'SAMEORIGIN';
  routes.get('/imprint/').status = 200;
  routes.get('/warcraft/warcraft.json').body = 'missing\n\n';
  routes.get('/_bunny/site.json').status = 200;
  const request = (url, optionsForRequest) => {
    if (url.endsWith('/search/')) throw new DOMException('Timed out', 'TimeoutError');
    return options.request(url, optionsForRequest);
  };
  await assert.rejects(verifyDeployment({...options, request}), /verification failed/);
  assert.deepEqual(delays, [5000, 10000, 20000]);
  const log = warnings.mock.calls.at(-1).arguments[0];
  for (const issue of ['X-Frame-Options', 'expected application/json', 'expected text/plain', 'unexpected redirect',
    '/notes/202612231612/ — body differs', '/imprint/ — expected HTTP 404', 'warcraft.json — body differs',
    'site.json — expected HTTP 403', 'request timed out']) assert.ok(log.includes(issue), issue);
  assert.doesNotMatch(log, /unexpected\.example|old Note/);
});

test('invalid deployment ID or local build stops before making any request', async t => {
  const {options, seen, put} = fixture(t);
  await assert.rejects(verifyDeployment({...options, id: ''}), /BUNNY_DEPLOY_ID/);
  put('/follow/notes/feed.json', '{"items":[{"url":"https://other.example/notes/123/"}]}');
  await assert.rejects(verifyDeployment(options), /local permalink/);
  put('/follow/notes/feed.json', JSON.stringify({items: [{url: origin + '/notes/202612231612/'}]}));
  put('/search/', 'stale asset URLs');
  assert.throws(() => deploymentChecks(options.dir), /Search page is missing/);
  assert.deepEqual(seen, []);
});

test('retired URLs and Bunny state cannot slip into a release', t => {
  for (const path of ['/imprint/', '/_redirects', '/deploys/1234/', '/_bunny/site.json']) {
    const {options, put} = fixture(t);
    put(path, 'stale');
    assert.throws(() => deploymentChecks(options.dir), /Retired URL|Bunny reserves/);
  }
});
