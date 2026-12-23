// MAGE_API_TOKEN=... npm run data:sync [-- --allow-empty]
import {siteDate, toDate} from '../config/utils/index.js';
import {mageSettings, openSnapshot} from './snapshot.js';

const text = value => typeof value === 'string' && value.trim();
// Mage sends calendar dates and timestamps. Older records use a space instead of T.
const completeDate =
  /^\d{4}-\d\d-\d\d(?:[T ]\d\d:\d\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d))?$/;

function painting(entry, index) {
  const {completedDate, game, item, modelCount} = entry ?? {};
  const date =
    text(completedDate) && completeDate.test(completedDate) && toDate(completedDate);
  if (!date || !Number.isFinite(+date)) {
    throw new Error(`entry ${index} has an invalid completedDate`);
  }
  if (!text(game) || !text(item)) {
    throw new Error(`entry ${index} needs game and item text`);
  }
  const count =
    typeof modelCount === 'string' && /^\d+$/.test(modelCount)
      ? Number(modelCount)
      : modelCount;
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new Error(`entry ${index} has an invalid modelCount`);
  }
  return {date, row: {completedDate, game, item, modelCount: count}};
}

export async function syncHobby(file, origin, token, {allowEmpty = false} = {}) {
  if (!token) throw new Error('MAGE_API_TOKEN is not set');
  const response = await fetch(new URL('/hobby', origin), {
    headers: {Authorization: `Bearer ${token}`},
    redirect: 'error',
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error(`mage answered HTTP ${response.status}`);
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error('response is not an array');

  // Mage can return [] on a database failure. Validate the whole response
  // before replacing the last good snapshot, keeping tied dates in source order.
  const snapshot = openSnapshot(file, {});
  if (!entries.length && Object.keys(snapshot.data).length && !allowEmpty) {
    throw new Error(
      'mage returned no entries but the snapshot has some (pass --allow-empty to accept)'
    );
  }
  const years = {};
  for (const {date, row} of entries.map(painting).sort((a, b) => a.date - b.date)) {
    (years[siteDate(date).year] ??= []).push(row);
  }
  return {count: entries.length, updated: snapshot.save(years)};
}

if (import.meta.main) {
  const {origin, token} = mageSettings();
  const file = new URL('../data/hobby.json', import.meta.url);
  try {
    const {count, updated} = await syncHobby(file, origin, token, {
      allowEmpty: process.argv.includes('--allow-empty')
    });
    console.log(
      `[data:sync] ${count} entries; ${updated ? 'data/hobby.json updated' : 'no change'}`
    );
  } catch (error) {
    console.error(`[data:sync] ${error.message}; data/hobby.json unchanged`);
    process.exitCode = 1;
  }
}
