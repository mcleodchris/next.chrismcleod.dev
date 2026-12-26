import {hashedFilename} from './filename.js';

// Only publish entry points. Partial styles and scripts aren't pages in the sitemap.
export function registerAssets(config, assets) {
  for (const [name, asset] of Object.entries(assets)) {
    config.on('eleventy.before', asset.reset);
    config.addTemplate(`asset-${name}.11ty.js`, asset.content, {
      permalink: asset.url,
      eleventyExcludeFromCollections: true
    });
  }
  config.addShortcode('siteCss', assets.style.content);
  config.addShortcode('assetUrl', name => assets[name].url());
}

// Share the exact compiled bytes between Eleventy's file output and the URL shortcode.
export function compiledAsset(source, compile) {
  const name = source.slice('./src'.length);
  let result;
  const load = () => {
    result ??= compile(source).then(content => ({content, url: hashedFilename(name, content)}));
    return result;
  };
  return {
    content: async () => (await load()).content,
    url: async () => (await load()).url,
    reset: () => {
      result = undefined;
    }
  };
}
