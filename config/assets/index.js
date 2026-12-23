import {compiledAsset, registerAssets} from './compiled.js';
import {compileStylesheet} from './css.js';
import {bundle} from './javascript.js';

const css = name => compiledAsset(`./src/assets/css/${name}.css`, compileStylesheet);
const js = name => compiledAsset(`./src/assets/scripts/${name}.js`, bundle);

export default function assets(config) {
  config.addWatchTarget('./src/assets/**');
  config.addPassthroughCopy('src/assets/fonts/');
  config.addPassthroughCopy('src/assets/images/icn-external.svg');
  config.addPassthroughCopy({'src/assets/images/pixel-meadow': 'pixel-meadow'});

  registerAssets(config, {
    style: css('design'),
    paintslam: css('paintslam'),
    notes: css('notes'),
    pathsStyle: css('with-paths'),
    script: js('design'),
    follow: js('follow'),
    bookmarks: js('filter-bookmarks'),
    'sequoia-subscribe': js('sequoia-subscribe'),
    'sequoia-comments': js('sequoia-comments')
  });
}
