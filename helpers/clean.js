import {rmSync} from 'node:fs';

// Remove only the requested build output. The rest of .cache is shared.
const output = process.argv[2] ?? 'dist';
if (!['dist', '.cache/serve', '.cache/design'].includes(output)) {
  throw new Error('Unknown build output: ' + output);
}
rmSync(new URL('../' + output, import.meta.url), {recursive: true, force: true});
