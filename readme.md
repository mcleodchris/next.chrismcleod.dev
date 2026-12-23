# chrismcleod.dev

Personal website of [Chris McLeod](https://chrismcleod.dev), built with [Eleventy](https://www.11ty.dev/) and deployed to Bunny.

## Requirements and commands

Use Node.js 26 and install dependencies with `npm ci`. Both CI workflows and nvm read `.nvmrc`. The matching `.tool-versions` entry selects Node for this project in mise.

Cheerio's selector dependencies still request `css-what` 6.x. A scoped npm override selects 8.1.0. Remove it once `npm ls css-what` resolves to 8.1.0 or later without the override, then run the tests and check both builds.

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
| `npm run new:post`, `new:note`, `new:bookmark`, `new:like` | Create a content file |

The sync commands read `MAGE_API_TOKEN` and optionally `MAGE_URL` from the environment or a `.env` file. See `.env-sample`. A build never needs the network or any secret.

Both `npm start` and `npm run build` use the layouts in [src/_layouts/](src/_layouts/). The development server writes to `.cache/serve/` so it can stay open during a production build. Only `dist/` includes analytics and live Sequoia widgets. Both commands generate missing or changed covers in their output directories and leave the source posts and tracked JPEGs untouched.

## Content

| Folder | Content | Published at |
| --- | --- | --- |
| `src/posts/` | Blog posts | `/blog/<title>/` |
| `src/notes/` | Short notes, many posted through mage's micropub endpoint | `/notes/<date>/` |
| `src/bookmarks/` | Links | `/bookmarks/<title>/` |
| `src/likes/` | Likes | not published |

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

Feeds are defined once, in `src/_data/feeds.js`, and rendered by the templates in `src/feeds/`.

## Images

1. Upload the image through mage. mage stores the original on the CDN (`https://assets.chrismcleod.dev`) and resized copies in several widths and formats.
2. Write ordinary Markdown with the CDN URL: `![Alt text](https://assets.chrismcleod.dev/... "Optional caption")`. An image on its own line becomes a `<figure>`, and its title becomes the caption.
3. Run `npm run images:sync`, or let CI do it. It records the image's size and which resized copies exist in `data/images.json`, and the build turns the image into responsive `<picture>` markup from that. Nothing is downloaded or resized at build time.

Readers can click an image in the text or a gallery to enlarge it, then click a detail to zoom in. The lightbox loads the original on demand. Images that are already links keep their destinations.

If the build warns `[images] N images have no manifest entry; run npm run images:sync`, those images are shown as a plain `<img>` of the original until the manifest is synced.

Some old images share a file name with another image in a different folder. The CDN keeps resized copies in one flat folder, so such images cannot have their own copies; they are always shown as their original. `images:sync` lists them.

Templates can use `{{ src | picture(alt, className, sizes) }}`, and the `{% image src, alt, caption, sizes, classes, lazy %}` shortcode remains for the few images that need a class or eager loading.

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

The homepage embeds the compiled stylesheet to avoid a render-blocking request. Other pages link to the same CSS as a cacheable file.

[design.css](src/assets/css/design.css) imports global font definitions and [component styles](src/assets/css/components/). PostCSS inlines imports and applies vendor prefixes. esbuild minifies the CSS and bundles JavaScript.

### Fonts

The reading settings offer Atkinson Hyperlegible Next, system serif, system sans-serif and Mono (iA Writer Duo and Quattro). The head script preloads the variable Atkinson file in `src/assets/fonts/atkinson/` only when that font is selected. The full fonts are retained for extended characters. Most pages only need the smaller Latin faces in `src/assets/fonts/latin/`. When updating the font sources, run `uv run helpers/subset-fonts.py` and commit those WOFF2 files and `src/assets/css/global/latin.css`. Normal builds use the committed files and need no Python environment. Font licences are in `src/assets/fonts/OFL-*.txt`.

### Loading assets

Eleventy appends a hash of each compiled CSS and JavaScript file to its URL. Unrelated edits leave the URLs unchanged. The search page renders the Pagefind UI without autofocus so the engine and index load on interaction. Posts import Sequoia modules as the reader approaches each component, or immediately for the relevant sign-in callback.

## Snapshots in `data/`

`data/` holds committed snapshots of Paintslam entries, image metadata and links to cross-posted notes. The sync commands write atomically after validating the response. If a sync fails, the build can still use the committed snapshot.

## Continuous integration

`.github/workflows/check.yml` builds and checks every pull request, with no secrets.

`.github/workflows/deploy-to-bunny.yml` runs on pushes to `develop`, on manual runs, and on the `function_trigger` repository dispatch that a Paintslam change sends. In order, it:

1. syncs `data/hobby.json`, `data/images.json` and `data/note-syndication.json`. A failed Paintslam sync stops a dispatch-triggered run. Other sync failures produce warnings.
2. generates social preview images, builds, and runs `npm run check`;
3. publishes new and changed posts to the AT Protocol with Sequoia (`npx sequoia publish`), which writes `atUri` into post front matter;
4. builds again and checks again, so pages include the new `atUri` values;
5. commits the generated state (`.sequoia-state.json`, posts, preview images, `data/`) back to `develop` with `[skip ci]`;
6. uploads `dist/` to Bunny storage.
7. On `develop`, asks Mage to cross-post new notes and retry pending deliveries.

If a run fails during steps 4–6, check whether step 5 committed `.sequoia-state.json` before re-running it. Without that state, Sequoia will see published posts as new again. Check the AT Protocol records first and, if necessary, commit the state file by hand.

The first deploy with the new cover template replaces the tracked post JPEGs and the default site card at their existing paths. It gives every post an `ogImageVersion`. Sequoia updates the existing standard.site documents in place. A repeat build with the same covers leaves their versions unchanged. To check the pending updates, run `npx sequoia publish --dry-run` after `npm run og` in a working copy. Check the Bluesky decisions too, since Sequoia can share recent posts without an existing Bluesky reference.

The deployment checks the pinned Sequoia CLI's output for a successful cover upload per document before it commits state. Keep Sequoia at 0.5.7 for this rollout. Version 0.5.8 changes how it hashes posts and extracts their text, and drops `canonicalUrl` on update. Revisit the record changes and [the log check](helpers/check-sequoia-publish.js) together when upgrading.

### Cross-posting notes

After each successful Bunny upload from `develop`, including Paintslam updates, the workflow calls Mage’s `/notes/webhook` in `publish` mode. It reuses the `MAGE_API_TOKEN` secret from the sync steps. Mage reads the public notes feed and tracks delivery to Mastodon and Bluesky separately.

The **next deployment** fetches the resulting links once from Mage’s authenticated `GET /notes/syndication`. The expected JSON array has one row per confirmed copy with `url` (the canonical note URL), `destination` (`mastodon` or `bluesky`) and `syndicationUrl` (the public social post URL). Only links to the matching account are accepted. A missing endpoint or invalid response leaves the snapshot intact. The sync merges copies by note path and network, so an omitted row does not remove an existing link. To retire a link, remove it from Mage and the committed snapshot.

If this step fails, the website is already live. Check the deployment log and let the next deployment retry outstanding deliveries. To preview pending deliveries, use [Mage’s dry run](https://github.com/mcleodchris/mage.chrismcleod.dev/blob/develop/README.md#safe-first-run). Keep the original baseline so historical notes stay excluded.

## Configuration outside this repository

The Bunny pull zone has settings that are not in this repository:

- Edge rules sending `/.well-known/webfinger*` and `/.well-known/host-meta*` to `https://fed.brid.gy/...` (Bridgy Fed), and `/feed/` to `/follow/blog/feed.atom`.
- Response headers:
  - `Content-Security-Policy: upgrade-insecure-requests; block-all-mixed-content;`
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: autoplay=(), camera=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), publickey-credentials-get=()`

## Vendored code

`src/assets/scripts/sequoia-comments.js` and `sequoia-subscribe.js` are web components from the [Sequoia](https://tangled.org/stevedylan.dev/sequoia) project, copied from `sequoia-cli` 0.5.7 (`node_modules/sequoia-cli/dist/components/`). When updating them, reapply the CSS custom properties for button styles and the deferred subscription and recommendation checks. Only visitors with a stored DID need an immediate status check. For everyone else, the first click checks for an existing Sequoia session before submitting an action.

## Credits

Based on the excellent [Eleventy Excellent](https://eleventy-excellent.netlify.app/) starter by [Lene Saile](https://www.lenesaile.com/).

All I've done is tweak a few minor knobs and dials here and there, to get things "just so" for my tastes. If you want a well thought-out and robust Eleventy starter, I recommend it.
