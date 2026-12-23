import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {pathToFileURL} from 'node:url';
import {paintingArchive} from '../config/filters/paintslam.js';
import {syncHobby} from './sync-data.js';

test('Paintslam only replaces its snapshot after validating all entries', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'paintslam-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const file = pathToFileURL(join(dir, 'hobby.json'));
  const entry = {
    completedDate: '2025-04-12T23:00:00Z',
    item: 'Library',
    game: 'Terrain',
    modelCount: 3
  };
  const records = [
    {...entry, completedDate: '2026-01-01', id: 99},
    entry,
    {...entry, completedDate: '2025-04-01 00:00:00.000Z', modelCount: '2'}
  ];
  let response = Response.json(records);
  t.mock.method(globalThis, 'fetch', () => response);
  const sync = options => syncHobby(file, 'https://mage.example', 'token', options);

  assert.deepEqual(await sync(), {count: 3, updated: true});
  const saved = readFileSync(file, 'utf8');
  const snapshot = JSON.parse(saved);
  assert.equal(snapshot['2026'][0].id, undefined);
  const {log} = paintingArchive(snapshot, 2025);
  assert.deepEqual(
    log.rows.map(row => row.date),
    ['2025-04-01', '2025-04-13']
  );
  assert.equal(log.total, 5);

  for (const bad of [
    {completedDate: '2025-02-30'},
    {completedDate: '2025-04'},
    {completedDate: '2025-02-28T24:00:00Z'},
    {completedDate: null},
    {game: ' '},
    {item: 2},
    {modelCount: '3x'},
    {modelCount: 1.5},
    {modelCount: '1e3'},
    {modelCount: -1},
    {modelCount: null}
  ]) {
    response = Response.json([entry, {...entry, ...bad}]);
    await assert.rejects(sync(), /entry 1/);
    assert.equal(readFileSync(file, 'utf8'), saved);
  }
  for (response of [
    Response.json({}),
    Response.json([]),
    new Response(null, {status: 503})
  ]) {
    await assert.rejects(sync());
    assert.equal(readFileSync(file, 'utf8'), saved);
  }
  response = Response.json(records);
  assert.deepEqual(await sync(), {count: 3, updated: false});
  response = Response.json([{...entry, modelCount: 4}]);
  assert.deepEqual(await sync(), {count: 1, updated: true});
  response = Response.json([]);
  await sync({allowEmpty: true});
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), {});
});
