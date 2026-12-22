import {execFileSync} from 'node:child_process';
import {globSync, unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import syntaxHighlight from '@11ty/eleventy-plugin-syntaxhighlight';
import pluginRss from '@11ty/eleventy-plugin-rss';
import inclusiveLangPlugin from '@11ty/eleventy-plugin-inclusive-language';

import collections from './config/collections/index.js';
import filters from './config/filters/index.js';
import shortcodes from './config/shortcodes/index.js';
import images from './config/images/index.js';
import {markdownLib} from './config/plugins/markdown.js';
import {iconVersion, writeIcons} from './design/icons.js';
import configureDesign from './design/configure.js';

/** @param {import("@11ty/eleventy").UserConfig} config */
export default function configureSite(config, {preview = false} = {}) {
  config.addWatchTarget('./src/assets/**');
  config.addWatchTarget('./design/**');
  config.addWatchTarget('./data/*.json');
  config.addPlugin(collections);
  config.addPlugin(filters);
  config.addPlugin(shortcodes);
  config.addPlugin(images);
  config.setLibrary('md', markdownLib);
  config.addPlugin(syntaxHighlight);
  config.addPlugin(pluginRss);
  config.addPlugin(inclusiveLangPlugin, {
    words: 'simply,obviously,basically,of course,clearly,everyone knows'
  });

  config.addPassthroughCopy('src/assets/fonts/');
  config.addGlobalData('iconVersion', iconVersion);
  config.addGlobalData('designPreview', preview);
  configureDesign(config, {preview});

  config.on('eleventy.after', async ({directories, runMode, results, incremental, dryRun}) => {
    if (dryRun) return;
    await writeIcons(directories.output);
    if (runMode !== 'serve') return;

    // Eleventy leaves old pages on disk when a post is renamed or removed.
    // Only prune the disposable dev output after a full render, before indexing.
    const output = resolve(directories.output);
    if (!incremental && output === resolve('.cache/serve')) {
      const current = new Set(results.filter(page => page.outputPath).map(page => resolve(page.outputPath)));
      for (const file of globSync('**/index.html', {cwd: output})) {
        const path = resolve(output, file);
        if (!current.has(path)) unlinkSync(path);
      }
    }
    execFileSync('pagefind', ['--site', output]);
  });

  return {
    markdownTemplateEngine: 'njk',
    htmlTemplateEngine: 'njk',
    dataTemplateEngine: 'njk',
    dir: {
      output: preview ? '.cache/design' : 'dist',
      input: 'src',
      includes: '_includes',
      layouts: '_layouts'
    }
  };
}
