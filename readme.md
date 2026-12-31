# chrismcleod.dev

Personal website of [Chris McLeod](https://chrismcleod.dev), built with [Eleventy](https://www.11ty.dev/) and deployed to Bunny.

## Requirements and commands

Use Node.js 26 and install dependencies with `npm ci`. Both CI workflows and nvm read `.nvmrc`. The matching `.tool-versions` entry selects Node for this project in mise.

Cheerio still requests older versions of `css-what` through its selectors and `parse5` through its HTML parser and adapters. Scoped npm overrides select `css-what` 8.1.0 and [`parse5` 8.1.1](https://github.com/advisories/GHSA-wp8c-jm64-5g84). Retire each override once `npm ls css-what parse5` shows patched versions throughout that dependency tree without it. Run the tests, check both builds and compare the feeds and Sequoia preview.

The workflows pin each GitHub Action to its release commit. When upgrading, update the commit and adjacent version comment together. The actions run on Node.js 24 and the site build uses Node.js 26.

| Command | What it does |
| --- | --- |
| `npm start` | Serve the site at http://localhost:3000 and rebuild pages and search on edits |
| `npm run design` | Include the private [recovery and branding previews](docs/design.md) at http://127.0.0.1:4317 |
| `npm run design:build`, `npm run design:check` | Build the preview in `.cache/design/` and check it |
| `npm run build` | Build the site into `dist/`, then index it for search with Pagefind |
| `npm test` | Run the unit tests (`*.test.js`, with Node's built-in test runner) |
| `npm run check` | Check the site, archives, assets and feeds in `dist/` |
| `npm run data:sync` | Refresh the Paintslam snapshot, `data/hobby.json`, from mage |
| `npm run images:sync` | Refresh the image manifest, `data/images.json` |
| `node helpers/sync-note-syndication.js` | Refresh the public links to cross-posted notes in `data/note-syndication.json` |
| `npm run og` | Render changed covers and record their versions for Sequoia (`npm run og -- --force` renders all) |
| `npm run sequoia:preview` | After a production build, preview AT Protocol writes and Bluesky shares offline |
| `npm run new:post`, `new:note`, `new:bookmark`, `new:like` | Create a content file |

The sync commands read `MAGE_API_TOKEN` and optionally `MAGE_URL` from the environment or a `.env` file. See `.env-sample`. A build never needs the network or any secret.

Both `npm start` and `npm run build` use the layouts in [src/_layouts/](src/_layouts/). The development server writes to `.cache/serve/` so it can stay open during a production build. Both commands generate missing or changed covers in their output directories and leave the source posts and tracked JPEGs untouched.

## Content

| Folder | Content | Published at |
| --- | --- | --- |
| `src/posts/` | Blog posts | `/blog/<title>/` |
| `src/notes/` | Short notes, many posted through Mage’s Micropub endpoint | `/notes/YYYYMMDDHHmm/` (UTC) |
| `src/bookmarks/` | Links | `/bookmarks/<title>/` |
| `src/likes/` | Likes | not published |

The site displays and groups dates in **Europe/London**, including British Summer Time. A date like `2002-05-09` stays on that calendar day. Include a UTC offset or `Z` in new timestamps. Existing timestamps without offsets retain their UTC interpretation. A Note published at `2025-04-12T23:00Z` would display on 13 April in London and keep the URL `/notes/202504122300/`. Each UTC minute has one Note URL.

The notes archive starts at `/notes/`, with older pages at `/notes/page-1/`, `/notes/page-2/`, and so on. Each page shows up to 25 full notes, newest first.

Front matter keys with special meaning:

- `bookmarkOf`: the bookmarked URL (bookmarks).
- `likeOf`: the liked URL (likes).
- `redirectFrom`: old paths (a string or a list) that should forward to this page; each gets a small redirect page.
- `ogImage`: the social preview image in `src/assets/images/social-preview/`; `npm run og` fills it in. Its name records the post's slug, so after a post's title changes `npm run og` makes a new image, deletes the old one, and adds the old URL to `redirectFrom` (see `docs/adr/0002-preview-image-name-records-the-slug.md`). A renamed bookmark needs its old URL added to `redirectFrom` by hand.
- `ogImageVersion` is a fingerprint of the rendered cover SVG. Sequoia hashes the post file, so a changed image needs a new fingerprint in the Markdown. The generator maintains this field. It leaves `atUri` and the filename alone when only the artwork changes.
- `atUri`: the post's AT Protocol record; Sequoia writes it.

Post and bookmark URLs, file names and preview image names all come from the title, through `config/identity/`. The terms are defined in `CONTEXT.md`.

Use `npm run design` and visit [the cover preview](http://127.0.0.1:4317/ideas/branding/) to check the [template](helpers/og-template.js) without editing any posts. Both builds use [the landscape mark](src/assets/images/pixel-meadow/landscape.svg) for browser icons.

Feeds are defined once in `src/_data/feeds.js` and rendered by the templates in `src/feeds/`. Links inside entries resolve against the individual page. Atom and RSS include the saved destination for every Bookmark, including those without a comment. JSON Feed exposes it in `external_url`.

## Images

1. Upload the image through mage. mage stores the original on the CDN (`https://assets.chrismcleod.dev`) and resized copies in several widths and formats.
2. Write ordinary Markdown with the CDN URL: `![Alt text](https://assets.chrismcleod.dev/... "Optional caption")`. An image on its own line becomes a `<figure>`, and its title becomes the caption.
3. Run `npm run images:sync`, or let CI do it. It records the image's size and which resized copies exist in `data/images.json`, and the build turns the image into responsive `<picture>` markup from that. Nothing is downloaded or resized at build time.

Readers can click an image in the text or a gallery to enlarge it, then click a detail to zoom in. The lightbox loads the original on demand. Images that are already links keep their destinations.

If the build warns `[images] N images have no manifest entry; run npm run images:sync`, those images are shown as a plain `<img>` of the original until the manifest is synced.

The manifest contains only original CDN URLs referenced by the site's public Markdown, templates and data. The scan skips Likes and the design preview. A direct link to a resized file, such as the feed avatar, does not add its original. Removing the last source reference drops the entry on the next sync. This leaves the file on the CDN and any previous Git history intact.

The CDN keeps resized copies in one flat folder. When two originals share a filename stem, the site displays the originals to avoid showing the wrong image. The sync checks the full Mage inventory in memory for these collisions, including uploads the site never references. Only referenced URLs appear in the manifest and collision report.

Keep images in Posts in Markdown. Gallery templates can use `{{ src | picture(alt, className, sizes) }}`. During a sync, an inconclusive probe preserves existing image metadata and leaves new images eligible for the next run. Use `npm run images:sync -- --reprobe` to refresh previously probed images.

Use `{% youtube "video-id", "Video title" %}` for a video. The layout loads the player once when the rendered page contains a video, including on the homepage. Readers without JavaScript get a direct YouTube link.

## Where to edit the site

Eleventy reads the site from `src/`. Each page declares its own URL and layout in front matter. For example, [the homepage](src/pages/index.njk) uses [the shared page shell](src/_layouts/base.njk). [Blog posts](src/posts/posts.11tydata.js) use [the post layout](src/_layouts/post.njk), which in turn uses that same shell.

| To change | Start here |
| --- | --- |
| A page, its URL or pagination | [src/pages/](src/pages/), including [the archive](src/pages/archive.njk) and [Paintslam](src/pages/paintslam.njk) |
| Navigation, the footer or the reading controls | [src/_layouts/base.njk](src/_layouts/base.njk) |
| A post, note or bookmark layout | [src/_layouts/](src/_layouts/) |
| Reusable markup and the archive map | [src/_includes/](src/_includes/) and [macros.njk](src/_includes/macros.njk) |
| Reading paths | [src/_data/readingPaths.json](src/_data/readingPaths.json) and [the editing guide](docs/design.md#editing-a-reading-path) |
| Site metadata, navigation links or historical redirects | [src/_data/](src/_data/) |
| Styles, browser scripts, fonts or images | [src/assets/](src/assets/) |
| Subscription feeds and downloadable indexes | [src/feeds/](src/feeds/) and [src/exports/](src/exports/) |
| Preview-only pages | [src/pages/preview/](src/pages/preview/) and [config/preview/](config/preview/) |

[.eleventy.js](.eleventy.js) loads the build plugins from [config/](config/). [Content filters](config/filters/content.js) connect posts, bookmarks and notes. [Asset registration](config/assets/index.js) controls the CSS and JavaScript bundles. [Image handling](config/images/) covers responsive images, favicons and social cards. [helpers/](helpers/) contains command-line tools and build checks.

### Styles

The homepage embeds the compiled stylesheet to avoid a render-blocking request. Other pages link to the same CSS as a cacheable file. Layout and page data select the active navigation `section`, the `listing` microformats and optional `pageStyle` and `pageScript` bundles. [Recovery styles](src/assets/css/recovery.css) ship only with the private design preview.

[design.css](src/assets/css/design.css) imports [component styles](src/assets/css/components/). The [CSS build](config/assets/css.js) adds the font faces from [fonts.json](src/assets/css/fonts.json). PostCSS inlines imports and applies vendor prefixes. esbuild minifies the CSS and bundles JavaScript.

### Fonts

The reading settings offer Atkinson Hyperlegible Next, system serif, system sans-serif and Mono (iA Writer Duo and Quattro). The head script preloads the variable Atkinson file in `src/assets/fonts/atkinson/` only when that font is selected. The full fonts are retained for extended characters. Most pages only need the smaller Latin faces in `src/assets/fonts/latin/`. When updating the font sources, run `uv run helpers/subset-fonts.py` and commit those WOFF2 files and `src/assets/css/fonts.json`. Normal builds use the committed files and need no Python environment. Font licences are in `src/assets/fonts/OFL-*.txt`.

### Loading assets

Eleventy uses the first 12 hexadecimal characters of the SHA-256 digest of each finished stylesheet, script and social preview JPEG in its public filename. A change to one file leaves the other URLs intact. Use `assetUrl` for CSS and JavaScript and `coverUrl` for the absolute social image URL. Only the hashed files ship. The stable JPEG names in `src/` are for Sequoia and rename detection.

The search page renders the Pagefind UI without autofocus so the engine and index load on interaction.

## Snapshots in `data/`

`data/` holds committed snapshots of Paintslam entries, image metadata and links to cross-posted notes. The sync commands write atomically after validating the response. If a sync fails, the build can still use the committed snapshot. Paintslam entries need a calendar date or timestamp with an offset, game and item names and a positive whole model count.

## Continuous integration

[Pull request checks](.github/workflows/check.yml) test both production and preview builds offline. Both workflows use `TZ=Europe/London`. The [link checker](helpers/check-links.js) follows redirects, checks local images and fragments, and compares the production sitemap to indexable canonical pages. New broken links and obsolete [historical exceptions](docs/design.md#run-and-review) fail the build.

[Deployment](.github/workflows/deploy-to-bunny.yml) runs on `develop` for pushes, manual runs and Paintslam’s `function_trigger` dispatch.

**Before enabling the replacement workflow**, follow the [Bunny Sites cutover and rollback instructions](docs/bunny-sites.md). Import the existing zone and verify a known-good deployment first. CI cannot do the initial migration.

1. Check the Bunny site, pull zone, HTTPS hostname and current deployment. Sync the committed snapshots. A failed Paintslam sync stops a dispatch-triggered run. Other sync failures produce warnings.
2. Generate the covers, build the site and run `npm run check`.
3. Validate Posts against Sequoia state, review the CLI dry run and check the publication account, remote documents and any proposed shares. A batch with writes reserves the `sequoia-pending` branch before publishing. Sequoia alone runs in UTC to preserve historical record timestamps.
4. After checking each write, cover upload and social reference, atomically push verified state, Posts, covers and snapshots to `develop` with `[skip ci]` and release the pending branch.
5. Rebuild and check the saved revision. Confirm the branch tip and recheck the Bunny target before deploying `dist/` as a versioned release.
6. [Verify the public site](helpers/check-deployment.js) against that build, including its deployment header, feeds, assets, redirects and error pages. Check the branch tip again before calling Mage. A failed check can leave the new website live.

**If only verification or Mage failed**, follow [delivery recovery](docs/publishing.md#retry-verification-or-mage) and use **Re-run failed jobs** for the current release. This repeats the public checks and delivery without publishing or uploading again.

**If the build and deploy job failed**, check `develop` and `sequoia-pending` before retrying. If the state commit succeeded and no pending branch remains, start a fresh run from the current tip. If the branch remains, reconcile the planned writes against the PDS and Bluesky before releasing it. See [publication setup and recovery](docs/publishing.md) for commands, artifacts and permissions.

The first cover refresh can update the entire Post archive at existing addresses. Review the dry run in a disposable checkout before deployment. Use `npm run sequoia:preview` so the preview uses the same [AT Protocol text conversion](docs/publishing.md#post-text-on-at-protocol) as deployment. Keep Sequoia pinned at 0.5.7 while the [log checks](helpers/check-sequoia-publish.js) depend on that version.

### Cross-posting blog posts

**Deploy Mage first.** Before enabling the website change, follow [Mage’s first-run instructions](https://github.com/mcleodchris/mage.chrismcleod.dev/blob/develop/README.md#safe-first-run) for `/blog/webhook`. Preview with `dry-run`, call `initialize` once and check that another dry run shows no deliveries. This records existing Posts without sharing them. Leave the Notes baseline alone.

After public verification passes for the current `develop` revision, CI calls both Mage webhooks in `publish` mode using `MAGE_API_TOKEN`. Mage reads [the blog feed](https://chrismcleod.dev/follow/blog/feed.json) and sends new Post URLs to Mastodon through Bridgy. Sequoia continues to handle Bluesky for Posts.

Both webhooks run even on unchanged deployments and Paintslam updates. If one fails, CI tries the other and reports the failure. The site is already live. Retry the failed job or let the next deployment pick up outstanding deliveries.

### Cross-posting notes

Mage’s `/notes/webhook` reads the public notes feed and tracks delivery to Mastodon and Bluesky separately.

The **next deployment** fetches the resulting links once from Mage’s authenticated `GET /notes/syndication`. The expected JSON array has one row per confirmed copy with `url` (the canonical note URL), `destination` (`mastodon` or `bluesky`) and `syndicationUrl` (the public social post URL). Only links to the matching account are accepted. A missing endpoint or invalid response leaves the snapshot intact. The sync merges copies by note path and network, so an omitted row does not remove an existing link. To retire a link, remove it from Mage and the committed snapshot.

## Configuration outside this repository

The Bunny pull zone has settings that are not in this repository:

- Edge rules sending `/.well-known/webfinger*` and `/.well-known/host-meta*` to `https://fed.brid.gy/...` (Bridgy Fed), and `/feed/` to `/follow/blog/feed.atom`.
- Response headers:
  - `Content-Security-Policy: upgrade-insecure-requests; block-all-mixed-content;`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: autoplay=(), camera=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), publickey-credentials-get=()`

## Credits

Based on the excellent [Eleventy Excellent](https://eleventy-excellent.netlify.app/) starter by [Lene Saile](https://www.lenesaile.com/).

All I've done is tweak a few minor knobs and dials here and there, to get things "just so" for my tastes. If you want a well thought-out and robust Eleventy starter, I recommend it.
