# Moving chrismcleod.dev to Bunny Sites

**Status on 26 December 2026** — Bunny Sites is serving the verified 23 December release. The [GitHub rehearsal](https://github.com/mcleodchris/next.chrismcleod.dev/actions/runs/51931277716) passed with the updated dependencies and actions. Keep the [deployment workflow](../.github/workflows/deploy-to-bunny.yml) paused until the redesign release is approved.

## What changes

The old action tries to remove the storage root before uploading. It has left old Likes pages, `/_redirects` and `/warcraft/warcraft.json` publicly accessible. A successful removal followed by an upload failure would leave a partial site.

[Bunny Sites](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/README.md#L1132-L1155) can import the storage and pull zones together, preserving the hostname, certificate and DNS. It adds state and rules blocking access to `_bunny/` and `deploys/`. The first deploy changes routing, caching and 404 handling. Old root files stay in storage and incur storage costs, but fall out of the served tree.

The CLI [uploads files with checksums](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/uploader.ts) under a versioned directory before switching the pull zone to it. That protects the live tree during upload. **A deploy promotes immediately.** Propagation and cache purges can take time. A failed confirmation can mean the new site is already serving.

## Fit with this site

- Before import, read-only checks found one storage-backed pull zone, no middleware script, no reserved root entries and no existing Site named `chrismcleod-dev`. These match the [import checks](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/api.ts#L733-L853).
- The 13 existing edge rules have no Sites naming conflict or competing origin URL override. Verify their behaviour after the switch. The import keeps them.
- The rehearsal produced 2,897 files. The only dot directory was `.well-known`, explicitly included by the uploader. No symlinks or reserved paths were found. Use the built `404.html` with `--no-spa`.
- The CLI sets a 30-day edge cache, browser revalidation for HTML and [one day for selected static assets](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/constants.ts#L133-L150). The pull zone ignores query strings in cache keys. The redesign puts a content hash in each compiled CSS, JavaScript and social preview JPEG filename. Old direct cover URLs retire with the redesign. Keep HTML revalidation enabled because each release includes only its current filenames. After promotion, use a returning browser to check that the new assets load and search still works. Pagefind manages its own index filenames.

## Rehearsal results

On a disposable site, two uploads, an unchanged deploy and rollback restored the expected files and headers. Removed files stopped resolving, including files left in the storage root. The stylesheet changed correctly despite query strings being ignored. Two representative content-type rules survived promotion and rollback. Without its rule, the publication discovery file came back as `application/octet-stream`. The disposable site has been removed.

## Cutover

Steps 1–3 record the completed migration. Resume at step 4 when preparing the redesign release.

1. Pause the deployment workflow for pushes, manual runs and Paintslam dispatches. Drain existing jobs and keep the old workflow disabled. Save the live build, root inventory and files, pull and storage zone settings, edge rules, hostnames, cache and custom 404 configuration. **Never run the old upload action against an imported zone.** Its root deletion could erase Sites state and deployment history.
2. Use `@bunny.net/cli@0.25.1` and check that the intended storage zone still has exactly one matching pull zone, no edge script and no reserved root entries. Review the interactive import with `bunny sites create chrismcleod-dev --from-zone "$STORAGE_NAME" --no-link`. The import itself creates no rollback version.
3. From a separate checkout of the **currently live revision**, deploy the verified existing build with `bunny sites deploy ./dist --site chrismcleod-dev --no-spa --no-link --output json`. Leave Sequoia, Git automation and Mage out of this step. Record the returned ID. Check `live`, `production`, the public `X-Bunny-Deploy`, HTTPS, feeds, discovery MIME type, edge rules, search, assets and custom 404 against **that revision**. The redesign checks below expect different URLs and files. If this first switch fails, inspect routing and restore the saved routing, cache and 404 settings as needed. **Never use `sites delete` to undo the import.** It deletes both zones.
4. Push the redesign, replacement workflow and its helpers together while deployment is disabled. Verify the remote `develop` revision contains the Sites workflow and no storage deletion step before resuming triggers. Check that the Actions secret `ACCESS_KEY` can manage the site and `ZONE_ID` contains the expected numeric pull zone ID. Only the preflight and deploy steps receive these as `BUNNYNET_API_KEY` and `BUNNY_PULL_ZONE_ID`. The workflow no longer uses `STORAGE_NAME` or `STORAGE_PASSWORD`. Keep the storage name for the manual import.
5. Review the [Sequoia preview and recovery procedure](publishing.md) before the first redesign run. Recheck Mage’s Note delivery preview. Enable the workflow and start a fresh manual run on `develop`. Never rerun the old workflow. Check the public site from a returning browser as well. CLI promotion is immediate and the CI checks see only the runner's network location.

## Release checks

The [Bunny wrapper](../helpers/bunny-sites.js) verifies the site name, pull zone, HTTPS hostname and current ID before the first build. It rechecks the storage zone and live ID immediately before uploading the saved `dist/` with `--no-spa`. A change during publication stops the upload. CI never imports, seeds or deletes a zone. The existing `deploy-develop` queue, both builds and Sequoia safeguards remain in place.

The [CLI result](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/deploy.ts#L597-L634) must identify this site, the expected production URL, a valid deployment ID and `live: true`. An unchanged deployment goes through the same checks so Mage can retry outstanding deliveries safely.

CI uses Bunny's [content hash](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/deploy-id.ts#L48-L82)
as the deployment ID. Only the upload step sets `GIT_CEILING_DIRECTORIES` to the
workspace so the CLI's Git lookup from `dist/` stops before reaching the checkout.
Recheck that lookup when upgrading the CLI. Identical builds reuse the uploaded
version. If a later build of the same commit produces different bytes, Bunny
[protects the live and rollback IDs](https://github.com/BunnyWay/cli/blob/v0.25.1/packages/cli/src/commands/sites/deploy.ts#L146-L198)
from replacement. Use the confirmed ID in the Actions log for recovery.
The sitemap sorts by URL and omits modification times for undated pages because
Eleventy otherwise uses the file creation time of each checkout.

`npm run check` validates the local inputs offline, including retired paths and reserved entries. It recomputes the hashes of the compiled bundles and all social covers from the output bytes. Duplicate versions, unhashed filenames and stale cover references in HTML and JSON Feed fail the checks. After promotion, the [public verifier](../helpers/check-deployment.js) requests the canonical URLs without credentials, cache busters or redirect following. It requires one complete passing round, with up to four attempts separated by 5, 10 and 20 seconds.

- Compare `X-Bunny-Deploy` and decompressed bytes against the saved build for the homepage, both JSON feeds and their newest Note and Post, blog Atom, OPML, publication discovery, search, every compiled stylesheet and script, the default and latest Post cover JPEGs, and Pagefind entry and index metadata. Check content types including `text/plain` for discovery and the homepage security headers.
- Require the actual custom 404 for retired Likes, Warcraft data, `/_redirects` and `/imprint/`. Bunny may add a single newline to this document.
- Check the three legacy feed redirects, the old Omarchy article redirect, both Bridgy Fed redirects, the retired WordPress ActivityPub inbox (410), and blocked `_bunny/` and `deploys/` paths (403). These edge responses need no deployment header. Check the destination article against the build separately.

Only a verified release still at the tip of `develop` can trigger Mage. The checks sample public behaviour. They cannot guarantee every edge location has updated or that a returning browser discarded cached assets.

## Recovery

If the upload succeeded, [retry verification and delivery](publishing.md#retry-verification-or-mage)
using the checks saved by that run. A fresh local build of the same commit can
produce different Pagefind files. For example, the Ubuntu and macOS builds of
`4f8274b5` had the same 908 page fragments in different orders, changing the
index hash. Keep the original checks for that deployment.

If the CLI or public checks fail, **assume the new version may already be live**. Mage is skipped. Pause further runs, compare the public header with `bunny sites deployments list chrismcleod-dev` and find the preflight ID in the job log. For a transient propagation failure, rerun just the public verifier from the matching saved build with `BUNNY_DEPLOY_ID="$DEPLOY_ID" node helpers/check-deployment.js`. This reads the live site and does not call Mage.

If the serving build is broken, identify the known-good retained ID and use `bunny sites deployments publish "$GOOD_ID" --site chrismcleod-dev`. An unchanged deployment may already be serving that ID. Confirm which deployment is live before switching. Recheck the restored URLs and bytes against that revision. Sites normally retains the live and previous versions. Avoid another deployment until recovery is complete.

A website rollback cannot undo AT Protocol writes, Git commits or delivered Notes. Reconcile those separately. Resume from the latest saved revision after resolving any pending publication. Only clean up the old root after the rollback window, using an explicit inventory that excludes `_bunny/` and `deploys/`.
