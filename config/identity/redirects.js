import {identity} from './index.js';

// A link can spell the same path with Unicode or percent escapes. Keep the
// published spelling when writing a redirect or linking to the current page.
export function pathKey(path) {
  try {
    path = decodeURI(path).normalize();
  } catch {
    // A malformed escape is a literal path, never a reason to guess a target.
  }
  path = path.replace(/\/index\.html$/, '/');
  return path.endsWith('.html') ? path : path.replace(/\/?$/, '/');
}

export function formerUrls(pages, legacyRedirects = {}) {
  const items = pages.filter(item => item.url);
  const current = new Map(items.map(({url}) => [pathKey(url), url]));
  const moves = new Map();
  function add(from, to) {
    const key = pathKey(from);
    if (!current.has(key)) moves.getOrInsert(key, {from, to});
  }

  // Published pages take precedence, then explicit Former URLs, differing
  // Sequoia paths, and finally addresses recovered from the archive.
  for (const item of items) {
    for (const from of [].concat(item.data?.redirectFrom ?? [])) {
      if (from) add(from, item.url);
    }
  }
  for (const item of items) {
    if (item.inputPath?.startsWith('./src/posts/')) {
      add(identity('post', item.data.title).sequoiaPath + '/', item.url);
    }
  }
  for (const [from, to] of Object.entries(legacyRedirects)) add(from, to);

  function resolve(path) {
    let key = pathKey(path);
    const seen = new Set();
    while (moves.has(key)) {
      if (seen.has(key)) throw new Error('Redirect loop at ' + key);
      seen.add(key);
      key = pathKey(moves.get(key).to);
    }
    return current.get(key) ?? key;
  }

  return {redirects: [...moves.values()], resolve};
}
