import {hash} from 'node:crypto';
import {appendFileSync, existsSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import {load} from 'cheerio';
import {origin, validDeployId} from './bunny-sites.js';
import {checkedCover, compiledAssets} from './check-assets.js';

const removed = [
  '/imprint/', '/likes/2024-01-08-6vdaa/', '/likes/2025-05-27-79867/',
  '/warcraft/warcraft.json', '/_redirects'
];
const webfinger = '/.well-known/webfinger?resource=acct:chrismcleod.dev@chrismcleod.dev';
const surfacePost = '/blog/installing-arch-linux-with-secure-boot-on-a-microsoft-surface-laptop-studio/';
const edgeRules = [
  {
    path: '/blog/installing-arch-and-omarchy-on-a-microsoft-surface-laptop-studio/',
    status: 301,
    location: origin + surfacePost
  },
  ...['/feed', '/feed/', '/feed.xml'].map(path => ({
    path, status: 301, location: origin + '/follow/blog/feed.atom'
  })),
  ...['/.well-known/host-meta', webfinger].map(path => ({
    path, status: 302, location: 'https://fed.brid.gy' + path
  })),
  {path: '/wp-json/activitypub/1.0/users/1/inbox', status: 410},
  {path: '/_bunny/site.json', status: 403}
];

// Build the expected responses offline, including the URLs a real reader
// will request. Never take an origin or a filesystem path from a response.
export function deploymentChecks(dir) {
  const checks = [];
  function file(path, ...types) {
    const local = decodeURIComponent(path.split('?')[0]);
    const body = readFileSync(join(dir, local, local.endsWith('/') ? 'index.html' : ''));
    checks.push({path, status: 200, body, types});
    return body;
  }

  function cover(html, slug) {
    const image = load(html)('meta[property="og:image"]');
    if (image.length !== 1) throw new Error('Expected exactly one og:image.');
    const href = image.attr('content');
    const name = slug ? `social-preview/${slug}-preview.jpeg` : 'opengraph-default.jpg';
    const {path, body} = checkedCover(dir, href, '/assets/images/' + name);
    checks.push({path, body, status: 200, types: ['image/jpeg']});
    return href;
  }

  cover(file('/', 'text/html'));
  for (const section of ['notes', 'blog']) {
    const feed = file(`/follow/${section}/feed.json`, 'application/json', 'application/feed+json');
    const first = JSON.parse(feed).items?.[0];
    const url = new URL(first?.url);
    const slug = decodeURIComponent(url.pathname).split('/');
    if (url.origin !== origin || url.username || url.password || url.search || url.hash ||
        slug.length !== 4 || slug[1] !== section || !slug[2] || slug[3] || /[\\%?#]/.test(slug[2])) {
      throw new Error(`Expected the latest ${section} URL to be a local permalink.`);
    }
    const html = file(url.pathname, 'text/html');
    if (section === 'blog' && cover(html, slug[2]) !== first._posse?.opengraph) {
      throw new Error('The latest blog cover differs between the article and JSON feed.');
    }
  }
  file('/follow/blog/feed.atom', 'application/atom+xml');
  file(surfacePost, 'text/html');
  file('/follow/feeds.opml');
  file('/.well-known/site.standard.publication', 'text/plain');

  const $ = load(file('/search/', 'text/html'));
  const assets = compiledAssets(dir);
  for (const [name, tag, attr] of [
    ['design.css', 'link[rel="stylesheet"]', 'href'],
    ['design.js', 'script[type="module"]', 'src']
  ]) {
    const asset = assets.get(name);
    if (!asset || $(`${tag}[${attr}="${asset.path}"]`).length !== 1) {
      throw new Error(`Search page is missing the current ${name}.`);
    }
  }
  for (const {path, body} of assets.values()) {
    const types = path.endsWith('.css') ? ['text/css'] : ['text/javascript', 'application/javascript'];
    checks.push({path, status: 200, body, types});
  }
  const entry = JSON.parse(file('/pagefind/pagefind-entry.json', 'application/json'));
  const index = entry.languages?.['en-gb']?.hash;
  if (!/^en-gb_[a-z0-9]+$/i.test(index)) throw new Error('Missing Pagefind metadata hash.');
  file(`/pagefind/pagefind.${index}.pf_meta`);

  const body = readFileSync(join(dir, '404.html'));
  for (const path of removed) {
    if (existsSync(join(dir, path, path.endsWith('/') ? 'index.html' : ''))) {
      throw new Error(`Retired URL is back in the build: ${path}`);
    }
    checks.push({path, status: 404, body, types: ['text/html']});
  }
  for (const reserved of ['_bunny', 'deploys']) {
    if (existsSync(join(dir, reserved))) throw new Error(`Bunny reserves /${reserved}/.`);
  }
  // A fresh runner can verify the exact saved build without rebuilding it
  // or passing the site itself through GitHub Actions outputs.
  return checks.map(({body, ...check}) => ({...check, sha256: hash('sha256', body)}));
}

function checkSecurityHeaders(headers) {
  for (const [name, expected] of [
    ['X-Content-Type-Options', 'nosniff'],
    ['X-Frame-Options', 'deny'],
    ['Referrer-Policy', 'strict-origin-when-cross-origin']
  ]) {
    if (headers.get(name)?.toLowerCase() !== expected) return `unexpected ${name}`;
  }
  const csp = headers.get('Content-Security-Policy')?.split(';').map(s => s.trim());
  if (!csp?.includes('upgrade-insecure-requests') || !csp.includes('block-all-mixed-content')) {
    return 'unexpected Content-Security-Policy';
  }
  const permissions = headers.get('Permissions-Policy')?.replaceAll(/\s/g, '').split(',');
  for (const feature of ['autoplay', 'camera', 'gyroscope', 'magnetometer', 'microphone', 'payment', 'publickey-credentials-get']) {
    if (!permissions?.includes(feature + '=()')) return `missing Permissions-Policy restriction for ${feature}`;
  }
}

async function checkResponse(check, id, request) {
  const {path, status, location, types, sha256} = check;
  let response;
  try {
    response = await request(origin + path, {redirect: 'manual', signal: AbortSignal.timeout(8000)});
    if (response.status !== status) return `expected HTTP ${status}, got ${response.status}`;
    const {headers} = response;
    if (location && headers.get('location') !== location) return 'unexpected redirect target';
    // Edge-generated redirects, blocks and the retired inbox have no deployment header.
    if (!types) return;
    if (headers.get('X-Bunny-Deploy') !== id) return 'wrong or missing X-Bunny-Deploy';
    const type = headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (types.length && !types.includes(type)) return `expected ${types.join(' or ')}`;
    const actual = Buffer.from(await response.arrayBuffer());
    // Bunny can append one newline to the custom error document.
    const extraLF = status === 404 && actual.at(-1) === 10;
    if (hash('sha256', actual) !== sha256 &&
        !(extraLF && hash('sha256', actual.subarray(0, -1)) === sha256)) return 'body differs from build';
    if (path === '/') return checkSecurityHeaders(headers);
  } catch (error) {
    return error.name === 'TimeoutError' ? 'request timed out' : 'request failed';
  } finally {
    if (response?.body && !response.bodyUsed) await response.body.cancel();
  }
}

export async function verifyDeployment({dir, id, plan, request = fetch, wait = sleep}) {
  if (!validDeployId(id)) throw new Error('Missing or invalid BUNNY_DEPLOY_ID.');
  const expected = dir ? deploymentChecks(dir) : plan;
  const required = ['/', '/follow/notes/feed.json', '/follow/blog/feed.json', ...removed];
  if (!Array.isArray(expected) ||
      expected.some(check => !check?.path?.startsWith('/') || !Array.isArray(check.types) ||
        ![200, 404].includes(check.status) || !/^[a-f0-9]{64}$/.test(check.sha256)) ||
      required.some(path => !expected.some(check => check.path === path))) {
    throw new Error('Missing or invalid deployment checks.');
  }
  const checks = [...expected, ...edgeRules, {path: `/deploys/${id}/index.html`, status: 403}];
  // Require a complete passing round. A stale edge can return different
  // releases across attempts, even when its deployment header is current.
  for (const delay of [0, 5000, 10000, 20000]) {
    if (delay) await wait(delay);
    const failures = [];
    for (let i = 0; i < checks.length; i += 6) {
      const batch = checks.slice(i, i + 6);
      const results = await Promise.all(batch.map(check => checkResponse(check, id, request)));
      results.forEach((problem, index) => {
        if (problem) failures.push(`${batch[index].path} — ${problem}`);
      });
    }
    if (!failures.length) return checks.length;
    console.warn(`Verification failures for ${id}:\n${failures.join('\n')}`);
  }
  throw new Error(`Public verification failed for ${id}. Check live routing before retrying or rolling back.`);
}

if (import.meta.main && process.argv[2] === '--plan') {
  const plan = deploymentChecks('dist');
  appendFileSync(process.env.GITHUB_OUTPUT, `checks=${JSON.stringify(plan)}\n`);
} else if (import.meta.main) {
  const id = process.env.BUNNY_DEPLOY_ID;
  const source = process.argv[2] === '--saved'
    ? {plan: JSON.parse(process.env.DEPLOYMENT_CHECKS)}
    : {dir: 'dist'};
  const count = await verifyDeployment({...source, id});
  console.log(`Verified ${count} public URLs for ${id}.`);
}
