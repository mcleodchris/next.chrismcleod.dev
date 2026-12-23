import {identity} from '../identity/index.js';
import {socialImageUrl} from '../filters/index.js';
import {generateImages} from '../../helpers/generate-og-images.js';

// Pages, JSON feeds and the private proof use the same versioned images.
export default function covers(config, {preview}) {
  let versions;
  config.on('eleventy.before', async ({directories}) => {
    versions = await generateImages({previewDir: directories.output});
  });
  function cover(title) {
    const ogImage = title && identity('post', title).previewImage;
    return {ogImage, ogImageVersion: versions[ogImage || 'opengraph-default.jpg']};
  }
  config.addFilter('previewCard', cover);
  if (preview) {
    config.addFilter('coverPath', title => {
      const url = new URL(socialImageUrl(cover(title)));
      return url.pathname + url.search;
    });
  }
}
