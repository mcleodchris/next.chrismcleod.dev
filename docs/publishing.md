# Publishing Posts and recovering an interrupted deployment

[Deployment](../.github/workflows/deploy-to-bunny.yml) runs only on `develop`.
It needs permission to push generated state to that branch and create and delete
`sequoia-pending` with an atomic Git push. Configure `PDS_URL` as the HTTPS origin
of the publication's PDS and set `ATP_APP_PASSWORD` for that account. The workflow
obtains the verified login handle from the PDS for the publication DID in
[sequoia.json](../sequoia.json). It no longer reads an `ATP_IDENTIFIER` secret.
Keep Sequoia pinned to 0.5.7 until its dry run, logging
and state semantics have been checked against the [tests](../helpers/publish-site.test.js).

## Post text on AT Protocol

The [publisher](../helpers/sequoia-content.js) uses the site's Markdown parser
and the built article to prepare plain text for Posts with any of these features.

- Footnotes get numbered markers such as `[1]` and matching notes at the end.
  Repeated references share a number.
- Fenced code blocks retain the original code, including indentation, blank
  lines and template expressions. Standalone Nunjucks raw wrappers are omitted.
- Reference-style links include the label and destination together, such as
  `Subscribe (https://example.org/feed.xml)`. Relative links resolve against
  the article's canonical URL.
- YouTube players become titles and direct links. An untitled video uses the
  Post title.
- Galleries link to the canonical blog page and list each caption or, if
  absent, the image description.

Other Posts keep Sequoia's usual Markdown conversion. If the publisher reports
missing or mismatched elements, rebuild the site and check the article against
its Markdown before retrying.

The publisher supplies that text in a temporary `sequoiaText` field, which
Sequoia reads into `site.standard.document.textContent`. Both the dry run and
publication use the same temporary files. Their hashes are saved in
`.sequoia-state.json`, so changing the generated text schedules an update even
when the Markdown is unchanged. The generated field stays out of the Post
sources and recovery files. A newly created Post still receives its verified
`atUri` in the source front matter.

## Before a rollout

Review large cover refreshes separately. In a disposable checkout, run
`npm ci`, `npm run og`, `npm run build`, `npm run check` and
`npm run sequoia:preview`. The preview runs offline with placeholder credentials.
Running `sequoia publish` directly would bypass the prepared text and produce
different hashes. Rebuild before previewing edits so the article HTML is current.
The publisher runs Sequoia in UTC to preserve timestamps recorded without
offsets. The site build continues to run in Europe/London.
Generating covers can rewrite the whole
archive. A cover-only update should produce no creates or new Bluesky shares.
Check the proposed paths against [the identity rules](../config/identity/index.js).

Local and PR checks work offline. Deployment first requires a [configured Bunny
Site](bunny-sites.md) with an existing rollback version. A missing site, mismatched
pull zone or missing HTTPS hostname stops the run before any Sequoia writes.
Once the build passes, [the publisher](../helpers/publish-site.js)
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
the checks again and verifies the branch tip before uploading to Bunny. Public
verification and a second tip check guard Mage delivery. If the upload or
verification fails, inspect [Bunny deployment history](bunny-sites.md#recovery)
as well as Git. A website rollback leaves previously saved Post state intact.

## Recover a failed run

### Retry verification or Mage

If **Build and Deploy Job** succeeded and only **Verify the live site and
deliver via Mage** failed, check the failed step. For a public mismatch, first
follow [Bunny recovery](bunny-sites.md#recovery). For a temporary DNS or Mage
failure, use [**Re-run failed jobs**](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs#re-running-failed-jobs-in-a-workflow)
on the current release. **Re-run all jobs** also runs the publisher and uploader.
Runs from before this split still use the old workflow. For those runs, let the
next deployment from current `develop` pick up pending deliveries.

GitHub retains the successful job's saved Git revision, Bunny ID and public
checks, including SHA-256 digests of the expected files. Each delivery attempt
checks out that revision, verifies the whole release in one passing round and
rechecks `develop` and `sequoia-pending` before calling Mage. It has read-only
repository access and receives no Bunny or AT Protocol credentials. If a newer
release has taken over, use that release. Mage tracks successful deliveries by
[URL and destination](https://github.com/mcleodchris/mage.chrismcleod.dev/blob/develop/README.md#delivery-and-retries).

### Diagnose Mage connectivity

The [28 December](https://github.com/mcleodchris/next.chrismcleod.dev/actions/runs/52381553379/attempts/1)
and [31 December](https://github.com/mcleodchris/next.chrismcleod.dev/actions/runs/52993600468/attempts/1)
2026 runners reported Tailscale connected, then `ENOTFOUND` during sync and
curl error 6 on both webhooks. A public CNAME pointing into MagicDNS can
[resolve without a final address](https://github.com/tailscale/tailscale/issues/7650).
The [runner setup](../helpers/connect-mage.sh) looks up the alias, asks
`tailscale ip -4` for the peer and maps just `mage.chrismcleod.dev` in the
disposable runner's hosts file. HTTPS still verifies the original hostname.
If peer lookup fails, the probe tries system DNS. Check the setup log and the
unauthenticated `GET /openapi.json` result before investigating the webhook token.
Ordinary syncs retain their snapshot fallbacks. A Paintslam dispatch still
requires a successful data sync.

### Find the affected Posts

When Sequoia exits unsuccessfully or its output fails verification, look for
`[Sequoia dry-run]` or `[Sequoia publish]` in the Actions log. The existing
`sequoia-recovery-<run>-<attempt>` artifact also includes `diagnostics.json`
with the phase, CLI exit code and issues. A dry run can fail before the plan
and state backups exist.

Each issue gives a fixed reason and, when identifiable, the source file and
cover filename. For example, a failed upload can produce this report even
when Sequoia saved the Post hash and returned success.

```json
{
  "phase": "publish",
  "exitCode": 0,
  "issues": [
    {
      "reason": "Cover upload failed",
      "file": "src/posts/2024-05-19-soaring.md",
      "cover": "soaring-preview.jpeg"
    }
  ]
}
```

The report omits raw CLI output, server messages and ambiguous filenames.
Use it to prioritise checks. A missing cover confirmation can accompany a
successful document write, and a Bluesky error can occur after the share
has already been sent. Verify the entire pending plan before retrying.

### Reconcile the publication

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
