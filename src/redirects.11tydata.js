import { identity } from '../config/identity/index.js';

/**
 * Old URLs that should forward to a page: every `redirectFrom` path, plus the
 * URL Sequoia advertises for a post when it differs from the post's own URL.
 */
const redirects = (pages, { legacyRedirects = {} } = {}) => {
  const items = pages.filter(item => item.url);
  const taken = new Set(items.map(item => item.url));
  const result = [];
  const add = (from, to) => {
    if (taken.has(from)) return;
    taken.add(from);
    result.push({ from, to });
  };
  items.forEach(item => {
    [].concat(item.data.redirectFrom ?? []).filter(Boolean).forEach(from => add(from, item.url));
  });
  items
    .filter(item => item.inputPath.startsWith('./src/posts/'))
    .forEach(item => {
      add(`${identity('post', item.data.title).sequoiaPath}/`, item.url);
    });
  // Earlier addresses still linked from the writing. Current pages take priority.
  for (const [from, to] of Object.entries(legacyRedirects)) add(from, to);
  return result;
};

// Wait for paginated archives to claim their URLs before creating redirects.
export default {
  pagination: { data: 'collections.all', before: redirects, size: 1, alias: 'redirect' }
};
