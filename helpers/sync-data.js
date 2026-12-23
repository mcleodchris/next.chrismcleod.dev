/**
 * Refreshes the committed Paintslam snapshot, data/hobby.json, from mage.
 *
 * Usage:
 *   MAGE_API_TOKEN=... npm run data:sync [-- --allow-empty]
 *
 * Builds never fetch this data; they read the snapshot. On any failure the
 * snapshot is left unchanged and the script exits with code 1. An empty
 * response never replaces a non-empty snapshot unless --allow-empty is given,
 * because mage answers with an empty array when its database query fails.
 */

import {mageSettings, openSnapshot} from './snapshot.js';

const {origin, token} = mageSettings();

const fail = message => {
  console.error(`[data:sync] ${message}; data/hobby.json unchanged`);
  process.exit(1);
};

/**
 * Groups entries by completion year, each year sorted by completion date.
 * Keeps only the fields the Paintslam pages show, leaving out mage's
 * database fields, which change on every save.
 */
const byYear = entries => {
  const years = {};
  for (const { completedDate, game, item, modelCount } of entries) {
    const year = new Date(completedDate).getFullYear();
    (years[year] ??= []).push({ completedDate, game, item, modelCount: parseInt(modelCount, 10) });
  }
  for (const year in years) {
    years[year].sort((a, b) => new Date(a.completedDate) - new Date(b.completedDate));
  }
  return years;
};

const isEntry = entry =>
  entry && typeof entry === 'object' &&
  ['completedDate', 'game', 'item', 'modelCount'].every(key => key in entry);

if (!token) fail('MAGE_API_TOKEN is not set');

let entries;
try {
  const response = await fetch(`${origin}/hobby`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) fail(`mage answered HTTP ${response.status}`);
  entries = await response.json();
} catch (error) {
  fail(`request failed: ${error.message}`);
}

if (!Array.isArray(entries)) fail('response is not an array');
const invalid = entries.findIndex(entry => !isEntry(entry));
if (invalid !== -1) fail(`entry ${invalid} lacks completedDate, game, item or modelCount`);

const snapshot = openSnapshot(new URL('../data/hobby.json', import.meta.url), {});
if (!entries.length && Object.keys(snapshot.data).length && !process.argv.includes('--allow-empty')) {
  fail('mage returned no entries but the snapshot has some (pass --allow-empty to accept)');
}

const result = snapshot.save(byYear(entries)) ? 'data/hobby.json updated' : 'no change';
console.log(`[data:sync] ${entries.length} entries; ${result}`);
