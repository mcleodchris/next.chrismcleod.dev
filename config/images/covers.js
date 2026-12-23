import {identity} from '../identity/index.js';
import site from '../../src/_data/meta.js';
import {generateImages} from '../../helpers/generate-og-images.js';

// Pages, JSON feeds and the private proof use the same versioned images.
export default function covers(config, {preview}) {
  let versions;
  config.on('eleventy.before', async ({directories}) => {
    versions = await generateImages({previewDir: directories.output});
  });
  function coverUrl(title) {
    const ogImage = title && identity('post', title).previewImage;
    const path = ogImage
      ? '/assets/images/social-preview/' + ogImage
      : site.meta_data.opengraph_default;
    const version = versions[ogImage || 'opengraph-default.jpg'];
    return site.url + path + (version ? '?v=' + version : '');
  }
  config.addFilter('coverUrl', coverUrl);
  if (preview) {
    config.addFilter('coverPath', title => {
      const url = new URL(coverUrl(title));
      return url.pathname + url.search;
    });
  }
}
