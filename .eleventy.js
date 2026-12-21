import syntaxHighlight from '@11ty/eleventy-plugin-syntaxhighlight';
import pluginRss from '@11ty/eleventy-plugin-rss';
import inclusiveLangPlugin from '@11ty/eleventy-plugin-inclusive-language';

import collections from './config/collections/index.js';
import filters from './config/filters/index.js';
import shortcodes from './config/shortcodes/index.js';
import images from './config/images/index.js';
import { compiledAsset, registerAssets } from './config/template-languages/assets.js';
import { compileStylesheet } from './config/template-languages/css-config.js';
import { bundle } from './config/template-languages/js-config.js';
import { markdownLib } from './config/plugins/markdown.js';
import { iconVersion, writeIcons } from './design/icons.js';

/** @param {import("@11ty/eleventy").UserConfig} eleventyConfig */
export default function (eleventyConfig, { preview = false } = {}) {
  eleventyConfig.addWatchTarget('./src/assets/**');

  eleventyConfig.addPlugin(collections, { preview });
  eleventyConfig.addPlugin(filters);
  eleventyConfig.addPlugin(shortcodes);
  eleventyConfig.addPlugin(images);
  if (!preview) {
    const assets = { style: compiledAsset('./src/assets/css/global.css', compileStylesheet) };
    for (const name of ['search', 'sequoia-comments', 'sequoia-subscribe']) {
      assets[name] = compiledAsset(`./src/assets/scripts/${name}.js`, bundle);
    }
    registerAssets(eleventyConfig, assets);
    eleventyConfig.addPassthroughCopy('src/assets/images/');
  }

  eleventyConfig.setLibrary('md', markdownLib);
  eleventyConfig.addPlugin(syntaxHighlight);
  eleventyConfig.addPlugin(pluginRss);
  eleventyConfig.addPlugin(inclusiveLangPlugin, {
    words: 'simply,obviously,basically,of course,clearly,everyone knows'
  });

  eleventyConfig.addPassthroughCopy('src/assets/fonts/');
  eleventyConfig.addGlobalData('iconVersion', iconVersion);
  eleventyConfig.on('eleventy.after', ({ dir }) => writeIcons(dir.output));

  return {
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
    dataTemplateEngine: 'njk',
    dir: {
      output: 'dist',
      input: 'src',
      includes: '_includes',
      layouts: '_layouts'
    }
  };
}
