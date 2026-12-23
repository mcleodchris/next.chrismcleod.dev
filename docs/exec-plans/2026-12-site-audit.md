# Site maintenance plan after the December 2026 audit

Local implementation and verification against `cdb3efc` · 23 December 2026

## Decisions and priorities

- Use **Europe/London** for the site calendar, including British Summer Time. Keep the current UTC-minute URL format for all Notes. Publishing two Notes in the same minute is rare enough to accept the risk of a build conflict.
- Drafts stay outside the repository. There are no checked-in draft Posts. No draft feature or change to the private design previews is planned.
- Protect publication state before merging changes that rewrite Posts. A push to `develop` deploys, and the first run of the new cover generator can update the entire archive.
- Keep the optimised wordmark inline. First visits transfer slightly fewer bytes with the artwork in the page.
- Remove the unused imprint and links to it. Preserve all other published addresses.
- Keep normal builds and pull request checks offline. Any live publication checks belong in the deployment job.

The audit passed all 53 unit tests and both sets of build checks. The baseline contains 565 Posts, 170 Bookmarks, 152 Notes, 887 indexed search pages and 1,325 generated HTML files. These are comparison figures for this revision. Derive future counts from content.

## Local verification

The checkboxes record work completed locally. Live publication, GitHub branch permissions and Bunny deployment remain release steps. Follow [the recovery procedure](../publishing.md) if publication is interrupted.

- All 87 tests and both sets of build checks passed. The production build has 1,326 HTML files, including 1,179 indexable pages, one 404 and 146 redirect stubs. All 887 search entries remain.
- The build removed only `/imprint/` and added redirects for `/rewriting-history/` and `/2021/05/21/summer-of-certifications/`. All 1,324 other HTML files retained their canonical URLs, including all 152 Note pages. All 144 earlier redirects, 7,039 existing element IDs on retained pages and feed identities matched.
- London, New York and UTC builds in a disposable checkout produced byte-identical copies of the 1,956 files outside the Pagefind directory. The search checks separately verified the indexed title for every Note.
- The original archive recovered 26 Post backlinks. The two restored addresses added three more. Four [unresolved destinations](../design.md#run-and-review) have exact source and target exceptions. The checker rejects new failures and stale exceptions.
- The repairs touch 33 source Posts. The first cover run in a disposable checkout generated 565 covers with no renames. A second run in UTC skipped all 565. The pinned CLI dry run proposed 565 updates, zero creates and zero new shares. Publication tests used temporary Git remotes and simulated PDS responses.
- The offset-free timestamps in *Soaring* and *It’s Probably WordPress* retain `2024-05-19T13:33:00Z` and `2024-02-24T23:46:00Z`. Sequoia’s child process uses UTC for this reason. London moves 11 Paintslam entries to the following calendar day across 6 and 15 August 2023 and 13 April 2025. Stored instants remain unchanged.
- Browser checks covered search, Bookmark filtering, footnotes, the player on both repaired pages and a six-video Post, direct links without JavaScript and lightbox behaviour with local image fixtures. The development server refreshed backlinks after adding, editing, renaming and deleting a temporary Post. The homepage picked up its video automatically.

## Delivery order

| Change | Outcome | Dependency |
| --- | --- | --- |
| 1 | Safe Sequoia publication and recovery | First change deployed |
| 2 | Consistent London dates and cover versions | 1 |
| 3 | Working links, media, sitemap and search | 1, then 2 for date checks |
| 4 | Reliable feeds and snapshot refreshes | 1 |
| 5 | Less repeated HTML and production CSS | Independent after 1 |
| 6 | Simpler content lookups, layouts and checks | After the relevant behaviour is covered |

Use separate, reviewable pull requests. Keep source content repairs separate from mechanical configuration changes so their publication impact is visible.

## 1. Make publishing safe to retry

Start with [the deploy workflow](../../.github/workflows/deploy-to-bunny.yml), [the publish log checker](../../helpers/check-sequoia-publish.js) and [the state checks](../../helpers/check-build.js). Keep Sequoia at 0.5.7 for this work.

The CLI looks up state by Markdown file path. A missing key selects create even if the Post has an `atUri`. A changed file with state but no `atUri` can also select create. Its state file is saved at the end of the batch. The current workflow runs a second build and check before pushing any of that state. A cancellation or a new commit on `develop` can strand a successful remote write.

### Before external writes

- [x] Limit the production job to `develop`, including manual runs, unless another release ref is deliberately supported. Retain deployment concurrency. Check the branch tip immediately before publishing and skip stale runs.
- [x] Check Posts and state in both directions. Require unique file paths and record URIs. Move a renamed Post's state key only on an unambiguous URI match, preserving its previous hash and Bluesky reference. Report unmatched deletions for review. Block mismatched or missing identities on an existing Post.
- [x] After generating covers and checking the build, inspect the proposed creates, updates and Bluesky shares with `npx sequoia publish --dry-run`. Compare every proposed create's Sequoia path against the remote documents for this publication, following all pages. Stop on an existing match, ambiguity or incomplete lookup. Use the recorded URI to check updates, including title changes. Keep remote access out of PR tests.
- [x] Before a batch that can write records, persist a small pending record containing the run, source commit and planned identities. A dedicated Git ref created only if absent is one option. A subsequent run must detect it even if the first runner vanished. Keep credentials and raw logs out of it.

### After publication

- [x] Treat CLI parse errors as failures, even if the log ends with “All posts are up to date”. Keep cover-upload checks and reconcile planned actions, resulting URIs and social references. Save a restricted recovery artifact on both success and failure, explicitly including the hidden state file, changed front matter and a sanitised summary when available.
- [x] Push verified state, changed Posts, generated covers and snapshots together with `[skip ci]` immediately after successful validation. Clear the pending record only once that commit is durable. Never force-push past another commit. Rebuild from the verified state, run the final checks and confirm the revision is still current before uploading to Bunny.
- [x] Document recovery in the [readme](../../readme.md). If the state commit succeeded, resume with the build and upload. If it failed or the batch stopped partway, compare the pending identities with the PDS and Bluesky, restore only verified URIs and social references, and leave unverified content eligible for update. Review `sequoia sync --dry-run` for diagnosis. A blanket write-sync can mark local edits as published and miss social references. Verify the next publish dry run before releasing the pending record.

**Acceptance.** Simulate a rename, a missing URI, a duplicate path, a parse error, an interrupted remote create, a failed cover upload, a rejected state push and an upload retry. Each logical Post has at most one remote create and one intended social share across retries. A failed final check prevents upload. Before the first rollout, review the full cover refresh separately. All 565 existing state entries matched at audit time.

## 2. Pin the London calendar

- [x] Set the following workflow-level environment in both [PR checks](../../.github/workflows/check.yml) and [deployment](../../.github/workflows/deploy-to-bunny.yml), so tests, sync, cover generation, builds and checks start consistently.

  ```yaml
  env:
    TZ: Europe/London
  ```

- [x] Put the same calendar policy in [the date utilities](../../config/utils/index.js) for local Eleventy builds, watch mode and standalone Node commands. Use explicit London formatting and date parts for timestamps. Treat a date such as `2002-05-09` as a calendar day. Preserve instants and UTC machine fields, including Note URL components. Record the existing interpretation of the two timestamps without offsets in *Soaring* and *It’s Probably WordPress* before changing parsing.
- [x] Use the same date parts in [archive grouping](../../config/filters/archive.js), [Note weekdays](../../src/_layouts/notes.njk), age warnings, reading path years, [Paintslam](../../config/filters/paintslam.js), [snapshot grouping](../../helpers/sync-data.js) and [cover generation](../../helpers/generate-og-images.js). Replace the custom parser and date arithmetic only where equivalent behaviour is covered, including the three-year warning threshold.
- [x] Review 11 Paintslam entries that display a day later in London than UTC. For example, `2025-04-12T23:00Z` falls on 13 April in London. Preserve the stored timestamp.

**Acceptance.** Run direct helper and build fixtures under UTC, Europe/London and America/New_York. Compare visible dates, archive months, Note URLs, feed timestamps and cover fingerprints. Include both daylight-saving transitions, month/year boundaries and a date-only Post. The original New York build changed 513 displayed Post dates and 515 cover versions. The fixed versions must agree across hosts. A second `npm run og` in a disposable checkout must make no further Post changes.

## 3. Repair navigation, media and discovery

### Links and relationships

- [x] Extend [the build checks](../../helpers/check-build.js) to resolve internal destinations relative to the source page, including absolute site URLs, directory indexes, encoded paths, redirects and fragment targets. Check local images too. Detect redirect loops and missing targets. Keep network calls out of this check.
- [x] Work through the 12 missing page links, 11 missing fragments and one missing image. Fix `blogpost` and `learn` in [Microsoft Role-Based Exams](../../src/posts/2023-08-24-microsoft-role-based-exams-now-open-book.md), `selhost` in [Next Steps with Bluesky](../../src/posts/2024-11-10-next-steps-with-bluesky.md) and the scheme on the Grunt link. Add the plural Former URL for *Summer of Certifications* alongside the singular one. Restore the verified destination for `/rewriting-history`.
- [x] Repair footnotes and return links in *Blog the Mobile Web*, *Calling It Quits on K*, *Hey 👋🏻 Goodbye* and *Fear to Tread*. Locate the original [My First Prototype screenshot](../../src/posts/2022-12-24-my-first-prototype.md) and supply alt text. Check the [four previously unresolved paths](../design.md) against the archive. If a target cannot be verified, record the exact source and missing target as a reviewed exception. Fail on new breakage and stale exceptions.
- [x] Share the Former URL map from [redirect generation](../../src/redirects.11tydata.js) with [citation indexing](../../config/filters/archive.js). Resolve internal paths before indexing backlinks, including old date-based paths. Preserve exact external Bookmark matches, query strings and fragments. Deduplicate source–destination pairs and exclude self-links. Verify the 26 missed relationships against the original archive.

### Media and generated pages

- [x] Load the YouTube player when rendered content contains `<lite-youtube>`, including the homepage. Give each embed an ordinary video link when scripts are unavailable. Remove the 21 manual flags once verified. Test the two previously inert embeds in *Apple AirPods* and *Microsoft Role-Based Exams* plus a page with multiple videos.
- [x] Migrate the five remaining [image shortcode](../../config/shortcodes/index.js) calls to Markdown. Separate the opening image from the paragraph in *Angel Exterminatus*, check the long Cloudflare alt text, and remove the three accidental `class="true"` values in *Fediverse Bridging*. Compare captions, sizes, loading and lightbox originals. Remove the unused shortcode and registration, retain the gallery picture filter and update the readme.
- [x] Add `addAllPagesToCollections: true` to topic, paginated blog and Note archive templates, following [Paintslam](../../src/pages/paintslam.njk). Compare [sitemap](../../src/assets/helperfiles/sitemap.njk) URLs with canonical indexable production pages. The sitemap omitted 254 topic pages, nine blog pages and six Note archive pages. Exclude redirects, the 404, private previews and non-page outputs.
- [x] Remove the unused imprint and any links to it. Check every rendered contact link for a destination and accessible text.
- [x] Supply Pagefind with the [dated Note title](../../src/_layouts/note.njk) already computed by the layout. Check actual index results so the 152 titles no longer all read “Note”.

**Acceptance.** No unexpected local link, fragment or image failures. Every indexable page appears once in the sitemap. Search, navigation, footnotes, video fallbacks and images work in representative pages with and without JavaScript. Review the list of Posts changed by content repairs before publishing.

## 4. Keep feeds useful and preserve good snapshots

- [x] Share one escaped Bookmark footer across [Atom](../../src/feeds/atom.njk) and [RSS](../../src/feeds/rss.njk) that includes the saved destination even without a comment. Preserve legacy entry links, IDs and limits and the JSON Feed `external_url`. Remove the second MarkdownIt instance, `mdInline` filter and computed `feedFooter`. Presently 12 of 50 modern entries have empty bodies and 8 of 24 legacy entries have nested paragraphs.
- [x] Resolve HTML links in [JSON Feed](../../src/feeds/json.11ty.js) against the individual page, as in the XML feeds. Test heading anchors, footnotes and root-relative links. Check decoded feed HTML as well as XML syntax, including titles and URLs with punctuation and ampersands.
- [x] In [cross-post formatting](../../config/filters/posse.js), count the finished text including the suffix with the destination's rules. Use grapheme-safe truncation, keep links intact and handle an oversized title or link explicitly. Cover the two Note examples `202612211544` and `202512281435`, currently 308 and 296 graphemes against the site's 295 target. Keep Mastodon's URL weighting separate.
- [x] In [image probing](../../helpers/image-probe.js), distinguish confirmed absence from timeouts, rate limits and server errors. Bound requests and retries. On an uncertain result, retain existing variants or leave a new image eligible for a future sync. Cover ordinary sync and `--reprobe` with mocked responses, including a good original followed by HTTP 503 for every variant.
- [x] In [Paintslam sync](../../helpers/sync-data.js), validate complete dates, nonempty game and item text and integer model counts before grouping and saving. Reject invalid or partially parsed numbers. Keep empty-response protection and atomic writes.

**Acceptance.** Exercise the nine current feeds, both legacy feeds and OPML. All Bookmark entries expose a usable saved link. Snapshot tests prove a transient or malformed response cannot replace good data and a later success can recover. Repeat identical syncs without changing files.

## 5. Reduce markup without delaying the wordmark

### Optimise the inline version first

The [wordmark](../../src/assets/images/pixel-meadow/wordmark.svg) was inlined in [the shared layout](../../src/_layouts/base.njk) on 1,181 pages before the imprint was removed. The following figures isolate the effect of SVGO 4.1.0 on the original homepage and hold the page count constant. Compression figures are local estimates using gzip level 6 and Brotli quality 5.

| Measurement | Current | Optimised inline | Saving |
| --- | ---: | ---: | ---: |
| SVG bytes | 5,458 | 4,094 | 1,364 (25.0%) |
| Homepage HTML, gzip | 20,723 | 20,158 | 565 |
| Homepage HTML, Brotli | 19,580 | 19,069 | 511 |
| Repeated SVG bytes across the build | 6,445,898 | 4,835,014 | 1,610,884 |

Sharp produced identical pixels at 166, 240, 336, 480, 672 and 1,008 pixels wide with both theme colours. Converting all paths reduced the SVG to 3,943 bytes, but Chromium drew the landscape edges slightly differently. Restoring the original landscape paths cost 25 compressed bytes. The resulting screenshots matched exactly at 390 and 1,440 pixels wide across eight public pages, the historical homepage and all four recovered drafts.

- [x] Optimise once when the artwork changes, keeping the [original artwork provenance](../design.md) documented. Preserve the viewBox, gradients, `currentColor`, hidden SVG semantics and accessible link name. Use the SVGO options tested below for the lettering and keep the original four landscape path attributes.

  ```js
  const options = {
    multipass: true,
    plugins: [
      'removeComments',
      {name: 'convertPathData', params: {
        makeArcs: false, floatPrecision: 6, straightCurves: false, applyTransforms: false
      }}
    ]
  }
  ```

- [x] Compare optimised inline with a same-origin, cacheable external SVG `<use>` with a stable root ID on inner pages. Keep the homepage inline during the trial. Reserve the dimensions, verify theme changes and gradients, and keep the public SVG path working.
- [x] Measure mobile and desktop visits to the homepage, a Post and a Note with both cold and warm caches. Compare at least ten runs per variant under the same network and CPU settings. Record first contentful paint, largest contentful paint, layout shift, transferred bytes and a filmstrip showing when the wordmark itself appears.
- [x] Adopt the external version on inner pages only if there is no visible blank masthead or additional layout shift. The proposed limit is a 50 ms regression in either median cold-load first paint or wordmark appearance. Review slow runs as well. If results are inconclusive or fail the threshold, keep the optimised version inline everywhere.

### Browser results

Chromium loaded the local production build with a fixed 65 ms server delay, Brotli quality 5 and external requests blocked. The narrow viewport used 4× CPU throttling. Each cell gives the median of ten visits per variant, inline first and external second. The homepage stayed inline in both groups as a control. Filmstrip frames supplied the first appearance of the wordmark. Median first contentful paint and largest contentful paint were equal in each group. All times are milliseconds.

| Width and page | Cold wordmark | Cold FCP / LCP | Warm wordmark | Warm FCP / LCP |
| --- | ---: | ---: | ---: | ---: |
| 390 homepage | 222 → 220 | 224 → 222 | 130 → 127 | 132 → 128 |
| 390 Post | 217 → 217 | 218 → 220 | 105 → 104 | 108 → 108 |
| 390 Note | 310 → 314 | 312 → 316 | 99 → 97 | 100 → 100 |
| 1,440 homepage | 175 → 177 | 178 → 180 | 95 → 94 | 96 → 96 |
| 1,440 Post | 167 → 167 | 170 → 168 | 89 → 89 | 92 → 92 |
| 1,440 Note | 195 → 197 | 196 → 200 | 84 → 85 | 84 → 88 |

The Post was `/blog/appraisal/` and the Note was `/notes/202612211544/`. Neither showed a layout shift in any run. One mobile homepage control run recorded 0.051 CLS. The slowest mobile Note showed the wordmark after 322 ms inline and 331 ms externally. All median differences were within the proposed 50 ms limit. External delivery added 289 bytes on the first Post visit and 324 on the first Note visit, saving 1,804 and 1,769 bytes respectively on a repeat visit. Keep the inline artwork for predictable first rendering without an extra request.

Including the CSS changes, production homepage HTML fell from 75,620 to 72,473 bytes, from 20,723 to 19,765 with gzip and from 19,580 to 18,677 with Brotli. The shared stylesheet fell from 30,547 to 28,771 bytes.

### Other reductions

- [x] Omit empty comment wrappers from [Bookmark listings](../../src/_layouts/bookmarks.njk) and [individual Bookmarks](../../src/_layouts/bookmark.njk). Make [the browser filter](../../src/assets/scripts/filter-bookmarks.js) and markup assertions tolerate absence. Verify Bookmark microformats and counts. This removes 236 empty elements at the baseline.
- [x] Move the recovery and transcript rules from [design.css](../../src/assets/css/design.css) to preview-only CSS. Keep the shared typography and print rules working. Check production CSS and compare the four recovered drafts and historical homepage in the design preview.

## 6. Simplify the supporting code

- [x] Extend [the existing per-build indexes](../../config/filters/content.js) with URL lookups for Posts and Bookmarks, reading path membership and adjacent Posts. Reuse the redirect-aware citation map. Replace repeated full-list searches where a keyed lookup removes code. Verify watch-mode invalidation after an edit, rename and deletion.
- [x] Move section, listing and optional asset choices out of URL conditionals in [the base layout](../../src/_layouts/base.njk) into the relevant page or layout data. Preserve navigation state, listing microformats, conditional styles, homepage CSS and production-only analytics.
- [x] Share the document loader, file inventory and diagnostics across [page checks](../../helpers/check-pages.js) and [build checks](../../helpers/check-build.js). Group checks by behaviour. Preserve existing coverage and command names. Keep independent expected values in tests so a broken production helper cannot validate itself.
- [x] Update [the readme](../../readme.md) and [design guide](../design.md) with the decisions, URL examples, recovery procedure, measured savings and any remaining historical exceptions.

## Release checks

Run the following against a clean checkout for each affected change. Run the preview checks in PR automation whenever shared layouts, assets or preview code change.

```sh
npm ci
npm test
npm run build
npm run check
npm run design:build
npm run design:check
```

Compare canonical URLs, redirects, feeds, search entries and generated files against the preceding revision. Review intentional differences. Normal builds must leave tracked content untouched. Run mutating generator tests in temporary copies. Exercise deployment failures with fixtures before a live rollout. If a release fails after publication, recover the recorded identities before retrying. Keep the last verified site available until a replacement passes checks.
