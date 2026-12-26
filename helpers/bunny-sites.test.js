import assert from 'node:assert/strict';
import {test} from 'node:test';
import {deploySite, inspectTarget} from './bunny-sites.js';

const target = {
  name: 'chrismcleod-dev',
  pullZoneId: 1234,
  storageZoneId: 5678,
  current: 'abc1234',
  hostnames: [{Value: 'chrismcleod.dev', IsSystemHostname: false, HasCertificate: true}]
};
const env = {BUNNY_PULL_ZONE_ID: '1234', EXPECTED_STORAGE_ID: '5678', EXPECTED_CURRENT: 'abc1234'};
const result = {site: target.name, production: 'https://chrismcleod.dev', id: 'def4567', live: true};

test('preflight rejects a missing seed, wrong zone or unverified public hostname', () => {
  const inspect = values => inspectTarget('1234', () => ({...target, ...values}));
  assert.deepEqual(inspect({}), {storageId: '5678', current: 'abc1234'});
  assert.throws(() => inspectTarget(undefined, () => target), /ZONE_ID/);
  for (const change of [
    {name: 'wrong-site'}, {current: null}, {current: 'a123\ncurrent=evil'},
    {pullZoneId: 3456}, {storageZoneId: null}, {hostnames: []},
    {hostnames: [{Value: 'chrismcleod.dev', HasCertificate: false}]}
  ]) assert.throws(() => inspect(change), /Unexpected|Seed/);
});

test('a manual promotion or a changed storage zone during publication prevents any upload', () => {
  for (const change of [{current: 'new123'}, {storageZoneId: 9999}]) {
    const calls = [];
    assert.throws(() => deploySite(env, args => {
      calls.push(args);
      return {...target, ...change};
    }), /changed since preflight/);
    assert.deepEqual(calls, [['sites', 'show', target.name]]);
  }
});

test('upload uses the validated zone and prebuilt dist, including unchanged deployments', () => {
  for (const response of [result, {...result, id: target.current, unchanged: true}]) {
    const calls = [];
    assert.equal(deploySite(env, args => {
      calls.push(args);
      return args[1] === 'show' ? target : response;
    }), response.id);
    assert.deepEqual(calls, [
      ['sites', 'show', target.name],
      ['sites', 'deploy', './dist', '--site', '5678', '--no-spa']
    ]);
  }
});

test('even a successful CLI exit must confirm the live deployment and a safe ID', () => {
  for (const change of [
    {site: 'wrong'}, {production: 'https://other.example'}, {live: 'true'},
    {unchanged: true, live: false}, {id: ''}, {id: '../path'}, {id: 'abcd\nready=true'}
  ]) {
    assert.throws(() => deploySite(env, args => args[1] === 'show' ? target : {...result, ...change}),
      /did not confirm/);
  }
});
