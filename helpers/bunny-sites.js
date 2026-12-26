import {spawnSync} from 'node:child_process';
import {appendFileSync} from 'node:fs';
import {join} from 'node:path';

const site = 'chrismcleod-dev';
const hostname = 'chrismcleod.dev';
export const origin = `https://${hostname}`;

export function validDeployId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9._-]{2,62}[a-z0-9]$/i.test(id) && !id.includes('..');
}

// Never print the CLI's raw output. The account key is available to these
// commands and a failed deploy can already have switched the live version.
function bunny(args) {
  const binary = join(process.env.RUNNER_TEMP, 'bunny-cli/node_modules/.bin/bunny');
  const {status, stdout} = spawnSync(binary, [...args, '--no-link', '--output', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const operation = `bunny sites ${args[1]}`;
  if (status !== 0) throw new Error(`${operation} failed. Check the installation, site and API permissions.`);
  try {
    return JSON.parse(stdout);
  } catch {
    throw new Error(`${operation} returned invalid JSON.`);
  }
}

export function inspectTarget(pullZoneId, run = bunny) {
  if (!/^[1-9]\d*$/.test(pullZoneId)) throw new Error('Missing or invalid ZONE_ID.');
  const target = run(['sites', 'show', site]);
  if (target?.name !== site || String(target.pullZoneId) !== pullZoneId ||
      !Number.isSafeInteger(target.storageZoneId) || target.storageZoneId < 1 ||
      !target.hostnames?.some(host => host.Value === hostname && !host.IsSystemHostname && host.HasCertificate)) {
    throw new Error('Unexpected Bunny site, zone or TLS hostname. Check docs/bunny-sites.md.');
  }
  if (!validDeployId(target.current)) {
    throw new Error('Seed and verify a known-good Bunny deployment before enabling CI.');
  }
  return {storageId: String(target.storageZoneId), current: target.current};
}

export function deploySite(env, run = bunny) {
  const {storageId, current} = inspectTarget(env.BUNNY_PULL_ZONE_ID, run);
  if (storageId !== env.EXPECTED_STORAGE_ID || current !== env.EXPECTED_CURRENT) {
    throw new Error('Bunny target or live deployment changed since preflight. Review before retrying.');
  }
  console.log(`Live before deployment: ${current}`);
  const result = run(['sites', 'deploy', './dist', '--site', storageId, '--no-spa']);
  if (result?.site !== site || result.production !== origin || result.live !== true || !validDeployId(result.id)) {
    throw new Error('Bunny did not confirm the expected live site and deployment ID.');
  }
  if (result.pruneFailures?.length) console.warn('Bunny could not prune all expired deployments.');
  return result.id;
}

if (import.meta.main) {
  const env = process.env;
  if (env.GITHUB_REF !== 'refs/heads/develop' || !env.GITHUB_OUTPUT || !env.RUNNER_TEMP || !env.BUNNYNET_API_KEY) {
    throw new Error('Expected a develop Actions run with the Bunny API key.');
  }
  if (process.argv[2] === '--preflight') {
    const {storageId, current} = inspectTarget(env.BUNNY_PULL_ZONE_ID);
    appendFileSync(env.GITHUB_OUTPUT, `storage_id=${storageId}\ncurrent=${current}\n`);
    console.log(`Checked ${site} and its current deployment ${current}.`);
  } else if (process.argv[2] === '--deploy') {
    try {
      const id = deploySite(env);
      appendFileSync(env.GITHUB_OUTPUT, `deploy_id=${id}\n`);
      console.log(`Bunny confirmed ${id}. Verify the public site before calling Mage.`);
    } catch (error) {
      console.error('Check live routing and deployment history before retrying. See docs/bunny-sites.md.');
      throw error;
    }
  } else {
    throw new Error('Specify --preflight or --deploy.');
  }
}
