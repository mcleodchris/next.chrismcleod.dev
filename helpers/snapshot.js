import {existsSync, mkdirSync, readFileSync, renameSync, writeFileSync} from 'node:fs';

export function mageSettings() {
  try {
    process.loadEnvFile();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  return {
    origin: process.env.MAGE_URL || 'https://mage.chrismcleod.dev',
    token: process.env.MAGE_API_TOKEN
  };
}

// Only create a missing snapshot when the caller supplies an initial value.
export function openSnapshot(file, initial) {
  const missing = initial !== undefined && !existsSync(file);
  const current = missing ? null : readFileSync(file, 'utf8');
  return {
    data: missing ? initial : JSON.parse(current),
    save(data) {
      const next = JSON.stringify(data, null, 2) + '\n';
      if (current === next) return false;
      if (missing) mkdirSync(new URL('.', file), {recursive: true});
      const temp = new URL(file.href + '.tmp');
      writeFileSync(temp, next);
      renameSync(temp, file);
      return true;
    }
  };
}
