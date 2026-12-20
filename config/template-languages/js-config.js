import esbuild from 'esbuild';
import { compiledAsset } from './assets.js';

async function bundle(path) {
  const output = await esbuild.build({
    target: 'es2020',
    entryPoints: [path],
    format: 'esm',
    minify: true,
    bundle: true,
    write: false
  });
  return output.outputFiles[0].text;
}

export default eleventyConfig => {
  eleventyConfig.addTemplateFormats('js');
  eleventyConfig.ignores.add('./src/**/*.11tydata.js');

  const scripts = new Map();
  for (const name of ['search', 'sequoia-comments', 'sequoia-subscribe']) {
    const path = `./src/assets/scripts/${name}.js`;
    scripts.set(path, compiledAsset(path, bundle));
  }
  eleventyConfig.on('eleventy.before', () => {
    for (const script of scripts.values()) script.reset();
  });
  eleventyConfig.addShortcode('scriptUrl', async name => scripts.get(`./src/assets/scripts/${name}.js`).url());
  eleventyConfig.addExtension('js', {
    outputFileExtension: 'js',
    compile: async (content, path) => scripts.get(path)?.content
  });
};
