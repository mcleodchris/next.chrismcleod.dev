import esbuild from 'esbuild';

export async function bundle(path) {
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
