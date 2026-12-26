import {compiledAsset, registerAssets} from './compiled.js';
import {compileStylesheet} from './css.js';
import {bundle} from './javascript.js';

const css = name => compiledAsset(`./src/assets/css/${name}.css`, compileStylesheet);
const js = name => compiledAsset(`./src/assets/scripts/${name}.js`, bundle);

export default function assets(config, {preview} = {}) {
  config.addWatchTarget('./src/assets/**');
  config.addPassthroughCopy('src/assets/fonts/');
  config.addPassthroughCopy('src/assets/images/icn-external.svg');
  // The historical screenshot alongside the artwork is preview-only.
  config.addPassthroughCopy({'src/assets/images/pixel-meadow/*.{svg,png}': 'pixel-meadow'});

  registerAssets(config, {
    style: css('design'),
    ...(preview && {recovery: css('recovery')}),
    paintslam: css('paintslam'),
    notes: css('notes'),
    pathsStyle: css('with-paths'),
    script: js('design'),
    follow: js('follow'),
    bookmarks: js('filter-bookmarks')
  });
}
