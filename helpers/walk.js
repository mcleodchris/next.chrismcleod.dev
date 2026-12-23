import {readdirSync} from 'node:fs';
import {join} from 'node:path';

// Visit files in source order, including hidden directories such as .well-known.
export function walk(folder, matches, files = []) {
  for (const entry of readdirSync(folder, {withFileTypes: true})) {
    const file = join(folder, entry.name);
    if (entry.isDirectory()) walk(file, matches, files);
    else if (matches(file)) files.push(file);
  }
  return files;
}
