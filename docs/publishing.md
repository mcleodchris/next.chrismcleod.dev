# Publishing Posts and recovering an interrupted deployment

[Deployment](../.github/workflows/deploy-to-bunny.yml) runs only on `develop`.
It needs permission to push generated state to that branch and create and delete
`sequoia-pending` with an atomic Git push. Configure `PDS_URL` as the HTTPS origin
of the publication's PDS and set `ATP_APP_PASSWORD` for that account. The workflow
obtains the verified login handle from the PDS for the publication DID in
[sequoia.json](../sequoia.json). It no longer reads an `ATP_IDENTIFIER` secret.
Keep Sequoia pinned to 0.5.7 until its dry run, logging
and state semantics have been checked against the [tests](../helpers/publish-site.test.js).

## Before a rollout

Review large cover refreshes separately. In a disposable checkout, run
`npm ci`, `npm run og`, `npm run build`, `npm run check` and
`TZ=UTC ATP_IDENTIFIER=dry-run.invalid ATP_APP_PASSWORD=unused npx sequoia publish --dry-run --verbose`.
The CLI requires credentials even for its offline dry run. These placeholder values
are sufficient. Run both CLI invocations in UTC to preserve timestamps recorded
without offsets. The site build continues to run in Europe/London.
Generating covers can rewrite the whole
archive. A cover-only update should produce no creates or new Bluesky shares.
Check the proposed paths against [the identity rules](../config/identity/index.js).

Local and PR checks work offline. In deployment, [the publisher](../helpers/publish-site.js)
verifies file identities and the CLI dry run. An unambiguous rename retains the
original record URI, content hash and Bluesky reference. Before a batch of writes,
it checks every page of the PDS document collection. If a Bluesky share is
planned it also checks the account's posts for a prior share by link or document
URI, including shares without a backlink. It saves the intended operations, run ID and source revision in `sequoia-pending:pending.json`.
An existing pending branch blocks all further publication and upload.

After Sequoia runs, the publisher checks document writes, cover uploads, hashes
and social references. A single atomic push saves the verified state, Posts,
covers and snapshots on `develop` with `[skip ci]` and removes the pending branch.
A competing push leaves the pending branch intact. The workflow rebuilds, runs
the checks again and verifies the branch tip before uploading to Bunny.

## Recover a failed run

Wait until the publisher has stopped. Inspect the remote before retrying.

```sh
git fetch origin develop
git log -5 --oneline FETCH_HEAD
git ls-remote --heads origin refs/heads/sequoia-pending
```

**If state reached develop and the pending branch is gone**, fix the build or
upload failure and start a fresh deployment on the current `develop` revision.
A rerun of the earlier SHA may be skipped as stale. Unchanged Posts will pass
the dry run without publishing again. If the run stopped before any external
write, address the original error and start a fresh deployment the same way.

**If a pending branch remains**, keep it in place while reconciling the batch.

```sh
git fetch origin refs/heads/sequoia-pending
git show FETCH_HEAD:pending.json
```

1. Match the run and source commit. When available, download its
   `sequoia-recovery-<run>-<attempt>` artifact. It contains the planned operations,
   `.sequoia-state.json` and front matter of affected Posts. It expires after three
   days and has the repository's artifact visibility. Keep credentials, raw logs
   and Markdown bodies out of it. A killed runner may leave only the pending branch.
2. Check each planned identity using `com.atproto.repo.listRecords` on the PDS.
   Use the publication DID, collection `site.standard.document` and every cursor.
   Filter by the `site` URI in [sequoia.json](../sequoia.json). Match updates
   by URI, including after title changes. Check creates by Sequoia path. Inspect
   the document's `bskyPostRef` and the account's Bluesky posts. A share can
   succeed before its reference is recorded. Leave the branch in place if any
   result is ambiguous.
3. Reconcile against the latest `develop`, preserving intervening edits. Restore
   only verified record identities in both front matter and the matching file
   key in `.sequoia-state.json`. Preserve each verified Bluesky URI and CID in
   `bskyPostRef`. Retain the prior content hash for unconfirmed content or cover
   uploads. For a newly verified record with uncertain content, set `contentHash`
   to an empty string so the next run updates that URI. Leave genuinely unwritten
   creates without a URI or state entry. Use `npx sequoia sync --dry-run` for
   diagnosis only. A write-sync can mark local edits as published and miss shares.
4. Run `npm test` and repeat the rollout checks in a disposable copy of the
   repair. Verify that no existing document or share is scheduled for creation.
   Push the reviewed repair with `[skip ci]` if needed. Confirm the repair reached
   `develop` and that the pending branch still identifies the same failed run.
   Only then remove that pending branch and start a fresh deployment on `develop`.
