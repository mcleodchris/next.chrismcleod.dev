import { resetManifestCache } from './manifest.js';
import { reportMissingImages } from './picture.js';
import covers from './covers.js';
import { iconVersion, writeIcons } from './icons.js';

export default (eleventyConfig, options) => {
  covers(eleventyConfig, options);
  eleventyConfig.addGlobalData('iconVersion', iconVersion);
  eleventyConfig.on('eleventy.after', async ({ directories, dryRun }) => {
    if (!dryRun) await writeIcons(directories.output);
  });

  // A glob over the folder, not the file: images:sync replaces the file by renaming,
  // which a watch on the file itself stops following.
  eleventyConfig.addWatchTarget('./data/**');
  eleventyConfig.on('eleventy.before', resetManifestCache);
  eleventyConfig.on('eleventy.after', reportMissingImages);
};
