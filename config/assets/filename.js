import {createHash} from 'node:crypto';
import {extname} from 'node:path';

// The URL changes only when the bytes served to the browser change.
export function hashedFilename(name, bytes) {
  const extension = extname(name);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12);
  return `${name.slice(0, -extension.length)}.${hash}${extension}`;
}
