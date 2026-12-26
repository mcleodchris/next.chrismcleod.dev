// Sequoia 0.5.7 looks up content hashes by file name and chooses the update
// target from front matter. Disagreement can turn an update into a create.
import {createHash} from 'node:crypto';
import {globSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import {identity} from '../config/identity/index.js';
import config from '../sequoia.json' with {type: 'json'};
import {readFrontMatter} from './front-matter.js';
import {publicationSource} from './sequoia-content.js';

const did = config.publicationUri.split('/')[2];
const document = 'site.standard.document';
const social = 'app.bsky.feed.post';
export const stateFile = '.sequoia-state.json';

function validUri(uri, collection) {
  const prefix = `at://${did}/${collection}/`;
  return (
    typeof uri === 'string' && uri.startsWith(prefix) && /^[a-zA-Z0-9._~:-]+$/.test(uri.slice(prefix.length))
  );
}

// Read-only in checks. Only the deployment writes the repaired keys to disk.
export function inspectPublication(
  root,
  {outputDir = join(root, config.outputDir), prepared = false} = {}
) {
  const state = JSON.parse(readFileSync(join(root, stateFile), 'utf8'));
  if (state.publication?.uri !== config.publicationUri || !Object.keys(state.posts).length) {
    throw new Error('Missing publication state or unexpected publication URI.');
  }
  const owners = new Map();
  const shares = new Set();
  for (const [file, {atUri, bskyPostRef}] of Object.entries(state.posts)) {
    if (!validUri(atUri, document) || owners.has(atUri)) {
      throw new Error('Invalid or duplicate document URI in state for ' + file);
    }
    if (bskyPostRef) {
      if (!validUri(bskyPostRef.uri, social) || !bskyPostRef.cid || shares.has(bskyPostRef.uri)) {
        throw new Error('Invalid or duplicate Bluesky reference for ' + file);
      }
      shares.add(bskyPostRef.uri);
    }
    owners.set(atUri, file);
  }

  const posts = [];
  const changes = [];
  // Keep the CLI's exact input bytes separate from the public recovery plan.
  const inputs = new Map();
  const paths = new Set();
  let renamed = false;
  for (const file of globSync('src/posts/**/*.md', {cwd: root})) {
    const source = readFileSync(join(root, file), 'utf8');
    const data = readFrontMatter(source);
    if (!data?.title) throw new Error('Missing Post title or invalid front matter in ' + file);
    const {atUri, title} = data;
    const path = identity('post', title).sequoiaPath;
    if (paths.has(path)) throw new Error('Duplicate Sequoia path ' + path);
    paths.add(path);

    const owner = owners.get(atUri);
    if (Object.hasOwn(state.posts, file) && state.posts[file].atUri !== atUri) {
      throw new Error('Missing or mismatched atUri in ' + file);
    }
    if (atUri !== undefined) {
      if (!owner) throw new Error('Unknown or duplicate atUri in ' + file);
      owners.delete(atUri);
      if (owner !== file) {
        state.posts[file] = state.posts[owner];
        delete state.posts[owner];
        renamed = true;
      }
    }
    const saved = state.posts[file];
    const post = {file, path, atUri, bskyPostRef: saved?.bskyPostRef};
    posts.push(post);
    const input = prepared ? source : publicationSource(source, data, outputDir);
    inputs.set(file, input);
    if (saved?.contentHash !== createHash('sha256').update(input).digest('hex')) changes.push(post);
  }
  if (owners.size) throw new Error('Review deleted published Posts: ' + [...owners.values()].join(', '));
  return {state, posts, renamed, changes, inputs};
}

// Public, read-only PDS checks. A missing local key never proves a Post is new.
export async function checkRemote(posts, plan, pds, request = fetch) {
  const base = new URL(pds);
  if (base.protocol !== 'https:' || base.href !== base.origin + '/') {
    throw new Error('Expected an HTTPS origin for PDS_URL.');
  }
  async function read(method, query) {
    const url = new URL('/xrpc/com.atproto.repo.' + method, base);
    url.search = new URLSearchParams({repo: did, ...query});
    const response = await request(url.href, {redirect: 'error', signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error(`PDS ${method} failed (HTTP ${response.status}).`);
    return response.json();
  }

  async function* list(collection) {
    const query = {collection, limit: 100};
    const cursors = new Set();
    for (;;) {
      const {records, cursor} = await read('listRecords', query);
      if (!Array.isArray(records)) throw new Error('Invalid PDS response.');
      for (const {uri, value} of records) {
        if (!validUri(uri, collection) || !value || typeof value !== 'object' || Array.isArray(value)) {
          throw new Error('Invalid PDS record.');
        }
        yield {uri, value};
      }
      if (cursor === undefined) return;
      if (!cursor || typeof cursor !== 'string' || cursors.has(cursor))
        throw new Error('Invalid PDS cursor.');
      cursors.add(cursor);
      query.cursor = cursor;
    }
  }

  const records = new Map();
  const paths = new Map();
  for await (const {uri, value} of list(document)) {
    if (typeof value.site !== 'string') throw new Error('Invalid PDS document.');
    if (value.site !== config.publicationUri) continue;
    if (typeof value.path !== 'string' || !value.path.startsWith('/'))
      throw new Error('Missing document path for ' + uri);
    const path = value.path.replace(/\/$/, '');
    if (paths.has(path) || records.has(uri)) throw new Error('Ambiguous PDS records for ' + path);
    records.set(uri, value);
    paths.set(path, uri);
  }
  // Even a creates-only batch needs a complete response. Verify that the PDS
  // returned all previously recorded documents for this publication.
  for (const {path, atUri, bskyPostRef} of posts) {
    if (paths.has(path) && paths.get(path) !== atUri)
      throw new Error('PDS already has a document for ' + path);
    if (!atUri) continue;
    const record = records.get(atUri);
    if (!record) throw new Error('PDS is missing the update target ' + atUri);
    if (
      record.bskyPostRef &&
      (record.bskyPostRef.uri !== bskyPostRef?.uri || record.bskyPostRef.cid !== bskyPostRef?.cid)
    ) {
      throw new Error('Reconcile the Bluesky reference for ' + atUri);
    }
  }

  // The CLI creates the share before attaching it to the document. An
  // interrupted older run may have left a share without that backlink.
  const shares = plan.filter(post => post.share);
  if (shares.length) {
    const targets = new Set(shares.map(post => post.path));
    const documents = new Set(shares.map(post => post.atUri).filter(Boolean));
    for (const uri of documents) targets.add(records.get(uri).path.replace(/\/$/, ''));
    for await (const {uri, value} of list(social)) {
      const link = value.embed?.external;
      if (!link) continue;
      const url = URL.parse(link.uri);
      if (
        (url?.origin === config.siteUrl && targets.has(url.pathname.replace(/\/$/, ''))) ||
        link.associatedRefs?.some(ref => documents.has(ref.uri))
      ) {
        throw new Error('Reconcile an existing Bluesky share before publishing: ' + uri);
      }
    }
  }

  // Sequoia writes under the logged-in account, even for a supplied atUri.
  // Use the verified login handle for this DID instead of a second identity.
  const account = await read('describeRepo');
  if (
    account.did !== did ||
    account.handleIsCorrect !== true ||
    typeof account.handle !== 'string' ||
    !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(account.handle)
  ) {
    throw new Error('Cannot verify the publication account on this PDS.');
  }
  return account.handle;
}
