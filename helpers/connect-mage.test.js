import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

// An isolated PATH prevents both real network requests and changes to /etc/hosts.
function runner(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mage-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const stub = (name, script) => writeFileSync(join(dir, name), '#!/bin/bash\n' + script, {mode: 0o755});
  stub('sleep', 'echo "$1" >> "$PATH/delays"');
  stub('dig', `
    [[ "$*" == *"mage.chrismcleod.dev CNAME" ]] || exit 1
    echo "peer.example.ts.net."
  `);
  stub('tailscale', `
    [[ "$*" == 'ip -4 peer.example.ts.net' ]] || exit 1
    if [[ ! -e "$PATH/started" ]]; then echo started > "$PATH/started"; exit 1; fi
    echo "$ADDRESS"
  `);
  stub('sudo', '[[ "$*" == "tee -a /etc/hosts" ]] && /bin/cat > "$PATH/hosts"');
  stub('curl', `
    [[ "$*" == *"https://mage.chrismcleod.dev/openapi.json" && "$*" != *Authorization* ]] || exit 1
    echo "$STATUS"
  `);
  return (address, status) => {
    const env = {PATH: dir, RUNNER_ENVIRONMENT: 'github-hosted', ADDRESS: address, STATUS: status};
    const result = spawnSync('/bin/bash', ['helpers/connect-mage.sh'], {env, encoding: 'utf8'});
    const file = name => existsSync(join(dir, name)) && readFileSync(join(dir, name), 'utf8');
    return {...result, hosts: file('hosts'), delays: file('delays')};
  };
}

test('Mage setup waits for the peer and pins only the HTTPS hostname on the runner', t => {
  const result = runner(t)('100.100.1.2', '200');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.delays, '0\n2\n');
  assert.equal(result.hosts, '100.100.1.2 mage.chrismcleod.dev\n');
  assert.doesNotMatch(result.stdout, /100\.100\.1\.2|peer\.example/);
});

test('a non-tailnet address is never pinned and an HTTPS redirect fails the probe', t => {
  const result = runner(t)('192.0.2.1', '302');
  assert.equal(result.hosts, false);
  assert.equal(result.delays, '0\n2\n5\n10\n');
  assert.match(result.stdout, /system DNS/);
  assert.match(result.stderr, /HTTP 302/);
  assert.equal(result.status, 1);
});
