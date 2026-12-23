import {readFile} from 'node:fs/promises';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import autoprefixer from 'autoprefixer';
import {transform} from 'esbuild';

// The subsetter records each full font and its Latin counterpart together.
// Declare the subset last so browsers prefer it for the characters it covers.
async function fontFaces() {
  const file = new URL('../../src/assets/css/fonts.json', import.meta.url);
  const {faces, latinRange} = JSON.parse(await readFile(file, 'utf8'));
  let css = '';
  for (const {family, style, weight, src, subset} of faces) {
    const face = (path, range) => `@font-face {
      font-family: '${family}';
      font-style: ${style};
      font-weight: ${weight};
      font-display: swap;
      src: url('/assets/fonts/${path}') format('woff2');
      ${range ? 'unicode-range: ' + range : ''}
    }`;
    // Duo and Quattro have no supplementary glyphs. Skip them for emoji.
    css += face(src, family === 'CascadiaCode' ? '' : 'U+0000-FFFF');
    css += face(subset, latinRange);
  }
  return css;
}

export async function compileStylesheet(source) {
  const css = await readFile(source, 'utf8');
  const result = await postcss([postcssImport, autoprefixer]).process(css, {
    from: source
  });
  const fonts = source.endsWith('/design.css') ? await fontFaces() : '';
  const {code} = await transform(fonts + result.css, {loader: 'css', minify: true});
  return code;
}
