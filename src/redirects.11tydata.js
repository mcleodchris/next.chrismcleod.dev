import {formerUrls} from '../config/identity/redirects.js';

// Wait for paginated archives to claim their URLs before creating redirects.
export default {
  pagination: {
    data: 'collections.all',
    before: (pages, {legacyRedirects} = {}) =>
      formerUrls(pages, legacyRedirects).redirects,
    size: 1,
    alias: 'redirect'
  }
};
