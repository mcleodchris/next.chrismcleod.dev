import fs from 'fs';
import path from 'path';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import autoprefixer from 'autoprefixer';
import cssnano from 'cssnano';
import { designTokensCss } from './design-tokens.js';

/** `@import-glob 'blocks/*.css';` becomes an `@import` of each matching file, in name order. */
const importGlob = {
  postcssPlugin: 'import-glob',
  Once(root, { result, AtRule }) {
    const base = path.dirname(result.opts.from);
    root.walkAtRules('import-glob', rule => {
      const pattern = rule.params.replace(/^['"]|['"]$/g, '');
      const files = fs.globSync(pattern, { cwd: base }).sort();
      rule.replaceWith(files.map(file => new AtRule({ name: 'import', params: `'${file}'`, source: rule.source })));
    });
  }
};

/** `@design-tokens;` becomes the design tokens as `:root` custom properties. */
const designTokens = {
  postcssPlugin: 'design-tokens',
  Once(root) {
    root.walkAtRules('design-tokens', rule => {
      rule.replaceWith(postcss.parse(designTokensCss()).nodes);
    });
  }
};

// CSS and JavaScript as first-class citizens in Eleventy: https://pepelsbey.dev/articles/eleventy-css-js/
export default eleventyConfig => {
  eleventyConfig.addTemplateFormats('css');

  // Compile once per build, shared by the homepage and the cacheable stylesheet.
  const entry = './src/assets/css/global.css';
  let stylesheet;
  const globalCss = async () => {
    stylesheet ??= postcss([importGlob, postcssImport, designTokens, autoprefixer, cssnano])
      .process(fs.readFileSync(entry, 'utf8'), { from: entry })
      .then(result => result.css);
    return stylesheet;
  };
  eleventyConfig.on('eleventy.before', () => {
    stylesheet = undefined;
  });
  eleventyConfig.addShortcode('globalCss', globalCss);
  eleventyConfig.addExtension('css', {
    outputFileExtension: 'css',
    compile: async (content, path) => path === entry ? globalCss : undefined
  });
};
