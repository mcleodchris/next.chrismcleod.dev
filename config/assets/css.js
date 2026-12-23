import { readFile } from 'node:fs/promises';
import postcss from 'postcss';
import postcssImport from 'postcss-import';
import autoprefixer from 'autoprefixer';
import { transform } from 'esbuild';

export async function compileStylesheet(source) {
  const css = await readFile(source, 'utf8');
  const result = await postcss([postcssImport, autoprefixer]).process(css, { from: source });
  const { code } = await transform(result.css, { loader: 'css', minify: true });
  return code;
}
