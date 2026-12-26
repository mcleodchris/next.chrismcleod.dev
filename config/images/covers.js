import site from '../../src/_data/meta.js';
import {generateImages} from '../../helpers/generate-og-images.js';

// Keep the previous render in memory only while Eleventy is watching.
export default function covers(config, {preview}) {
  let cards;
  config.on('eleventy.before', async ({directories}) => {
    cards = await generateImages({previewDir: directories.output, previous: cards});
  });
  function coverPath(title) {
    const card = cards.get(title || '');
    if (!card) throw new Error('No generated cover for ' + title);
    return card.path;
  }
  config.addFilter('coverUrl', title => site.url + coverPath(title));
  if (preview) config.addFilter('coverPath', coverPath);
}
