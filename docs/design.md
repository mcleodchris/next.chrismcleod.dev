# A blog you can read in both directions

**Put the newest post and the whole span of the writing on the same page.** A regular reader can read the whole post here. Someone arriving for the first time can see 24 active years of writing, pick one and start there. A reader who lands on a post from a search engine should have the same chance of finding a second one.

[Find the source files](../readme.md#where-to-edit-the-site) · [Open the preview](http://127.0.0.1:4317/) · [Browse the dates](http://127.0.0.1:4317/blog/) · [Try a reading path](http://127.0.0.1:4317/paths/) · [Compare the recovered posts](http://127.0.0.1:4317/archive/pixel-meadow/)

## What makes it yours

In [Does Your Blog Design Influence What You Write?](../src/posts/2005-09-01-does-your-blog-design-influence-what-you-write.md) you described how a professional-looking site could make you feel obliged to write about work. I'd give a post about painting miniatures exactly the same space as a guide to moving servers. The biography lives on About. Notes and Bookmarks have their own front doors, and share full-text search with the posts.

Pixel Meadow gave the homepage its rhythm. A short hello doubles as navigation under the masthead. The original **Latest Little Thing** badge sits beside the newest post. The archive map and **The Four Less Recent** share the other column. On narrow screens, **More posts** beside the date skips past the article to both. The title and section links point to the permanent post, so shared links survive the next update.

The [wordmark](../src/assets/images/pixel-meadow/wordmark.svg) combines the landscape curves from `Master_logo.ai` with the outlines of your name in Podium Regular and Fine. The hidden text provides the accessible name and the h-card name. No Podium font is served. The greens and blues show writing activity.

The wordmark stays inline on every page. SVGO reduced the outlines and removed whitespace. The four paths in the 2005 Pixel Meadow landscape retain their original coordinates to preserve the edges of the gradients in Chromium. The final SVG is 4,094 bytes, down from 5,458, and needs no extra request. The [audit measurements](exec-plans/2026-12-site-audit.md#optimise-the-inline-version-first) cover first visits and repeat views. The public SVG remains at `/pixel-meadow/wordmark.svg`.

The [Latest Little Thing](../src/assets/images/pixel-meadow/latest_little_thing.svg) and [Four Less Recent](../src/assets/images/pixel-meadow/4_icon.svg) badges use the paths from the original Illustrator files. SVG gradients and blur replace the bitmap shadows. The original PNGs remain available at their old URLs.

The old homepage used green titles, cyan subheadings and orange details. Here the orange picks out dates and list markers. Only large titles use the brighter lime in light mode. Small green text and the increased contrast setting use a darker shade. Notes use a sky tint, tips use pale green, and warnings use peach. Article links keep their teal and underline. The archive highlights the chosen year and month in lime with bold text and `aria-current`.

Open **Aa Reading settings** in the header to choose a font and a theme. On small screens the button shows **Aa**. The browser remembers both choices across the site. System follows your device’s light or dark setting.

Atkinson Hyperlegible Next is the default, including when JavaScript is disabled. Its weights and italics share [one unmodified variable WOFF2](../src/assets/fonts/atkinson/AtkinsonHyperlegibleNextVF-Variable.woff2) from the Braille Institute. System Serif and System Sans-serif use the [System Font Stack](https://systemfontstack.com/) fallbacks for text and code without downloading fonts. Mono pairs iA Writer Duo for text with Quattro for headings and Cascadia Code for code. Either previous iA preference selects Mono.

## Icons and social previews

[Review any post cover](http://127.0.0.1:4317/ideas/branding/) alongside the site card and the browser icons. The icon comes straight from the [Pixel Meadow landscape](../src/assets/images/pixel-meadow/landscape.svg). The Apple and maskable versions have room around the mark for rounded corners.

The site card shows the whole archive. On a post, the twelve squares run from January to December of its year. Earlier months use the archive colours. The larger orange square marks the publication month. Later months stay empty, so publishing a new post leaves older cards alone.

Individual Notes and Bookmarks omit preview images from their social metadata and JSON Feed entries. Their archive pages keep the site card.

[The shared template](../helpers/og-template.js) sets the titles in Atkinson Hyperlegible Next, with iA Writer Duo for the date and address and Noto Emoji for pictographs. The build uses font outlines, so it needs no system font installation. The build hashes the final 1200 × 630 JPEG bytes. HTML, JSON Feed and the branding preview share one lookup for the resulting filenames. The development server keeps this lookup in memory between builds.

`npm run design:build` writes to `.cache/design/`. Only the deployment’s `npm run og` updates the source JPEGs and the `ogImageVersion` in each affected post. This field tracks changes to the SVG artwork independently of differences between JPEG encoders. The [source filename](adr/0002-preview-image-name-records-the-slug.md) stays stable when the artwork changes. Sequoia can then replace the cover on the existing standard.site document. The first run updates the whole archive. Subsequent runs update only changes.

## Three ways in

- **Remember roughly when?** Each column on the homepage represents a year, January at the top. Colour runs from one post to five or more in a month. Blank squares mean no surviving post in this collection. Follow a year into the browser sketched in [Archive Digging](../src/posts/2004-12-07-archive-digging.md). Try [August 2018](http://127.0.0.1:4317/blog/#month-2018-08) with 54 posts. Every populated month is an HTML fragment. The script limits the view to a selection. Without it all titles are available to the browser's Find command.
- **Remember the subject?** [Topics](http://127.0.0.1:4317/topics/) counts posts separately from other kinds of writing. [Search](http://127.0.0.1:4317/search/) covers posts, notes and bookmarks. Dates, tags, older and newer neighbours, and links back from other posts keep discovery available on individual pages.
- **Just browsing?** Short [reading paths](http://127.0.0.1:4317/paths/) connect writing across years, including Linux wireless in 2004 and 2026. Start with [working from home](http://127.0.0.1:4317/paths/#working-from-home). In 2005 the first tip was to get up early. By 2024 the time before work sometimes went on flying a dragon round Pandaria. These are hand-picked sequences. Elsewhere the build finds posts that actually linked to the one being read.

### Homepage archive map

The map opens at the most recent year. Use the arrow buttons, drag with a mouse, or swipe to browse older years. Hover or focus a column to see its post count. With a year focused, the left and right arrow keys skip empty years. Home and End jump to the first and last populated years.

Each month keeps its square shape as the archive grows. The cells are 24px on desktop and 32px at widths up to 55rem or with a coarse primary pointer. Without JavaScript the year links and native horizontal scrolling still work.

## Editing a reading path

Edit [src/_data/readingPaths.json](../src/_data/readingPaths.json). Each key is a stable fragment such as `work` in [`/paths/#work`](http://127.0.0.1:4317/paths/#work). Set `name` to the display title and list the last part of each blog URL under `slugs` in reading order. Eleventy resolves the original posts, titles and dates and reports a missing slug at build time. The posts keep their permanent URLs. Each shows its position, the next story and the complete sequence with the current entry marked.

Use `intro` for an introduction that appears only in the reading paths archive, as in [Getting back to normal](http://127.0.0.1:4317/paths/#getting-back-to-normal). To feature a path on one other page, add a short introduction under `about`, `follow` or `bookmarks`. The introduction also appears in the archive, and each post links back to that page. The biography and its links live in [about.njk](../src/pages/about.njk). Use the optional `topic` field for a two-way link with a tag archive. Set `topicLabel` to customise the link text.

For a new certification, add the `certifications` tag to the post. It automatically joins [the full list](http://127.0.0.1:4317/tags/certifications/). To include it in [Always be learning](http://127.0.0.1:4317/paths/#always-be-learning), put its slug in that path’s list as well. The homepage dates, contents, counts and next links update on the next build.

## Follow and Bookmarks

[Follow](http://127.0.0.1:4317/follow/) uses the existing feed definitions. The copy buttons use the canonical RSS addresses even in the local preview. The page links to [Elsewhere](http://127.0.0.1:4317/follow/#follow-me-elsewhere) and the [social media reading path](http://127.0.0.1:4317/follow/#social-media). [Sharing links](http://127.0.0.1:4317/bookmarks/0/#sharing-links) lives alongside the searchable bookmark list. All bookmarks and reading paths remain available with JavaScript disabled.

### Where those links led

Keep saving bookmarks as usual. When a later blog post links to the exact `bookmarkOf` URL, including the query and fragment, the next build adds the post to the [list](http://127.0.0.1:4317/bookmarks/0/) and the individual bookmark page. Repeated links in a single post count once.

To tell the story in your own words, add an optional `followUp` to the bookmark’s front matter, as in [the Bluesky bookmark](../src/bookmarks/2024-11-03-self-hosting-a-bluesky-pds-and.md).

```yaml
followUp:
  post: next-steps-with-bluesky-hosting-your-own-data-and-more-on-the-api
  note: >-
    A week later I’d set up my own server.
    It took about twenty minutes, DNS included.
```

Use the post’s URL slug. The build checks that the post exists and is newer than the bookmark. It can be a post that never linked to the original. The optional `note` is plain text. If you leave it out, the title links to the post. The most recent follow-up by **post date** gets the top spot. Earlier connections remain in the expandable list. When a post belongs to a reading path, the build adds a link using its `linkLabel` or name.

[Bookmark JSON](http://127.0.0.1:4317/bookmarks/data.json) keeps the original fields. Each record gains `linkedIn`, an array of canonical URLs for later posts citing the bookmark. The optional `followUp` contains the canonical `post` URL and, where available, `note` and `readingPath`.

**One that stuck** is an editorial aside in [bookmarks.njk](../src/_layouts/bookmarks.njk). The choice and wording are hand-written. Its link comes from the Atkinson bookmark, and the aside disappears if that bookmark is missing.

## Notes along the way

[Notes](http://127.0.0.1:4317/notes/) groups the stream by day. Day labels and clock times use Europe/London. Each timestamp links to the note’s permanent UTC-minute address. Search results use the dated title even though the visible heading stays “Note”. The introduction links to the two social profiles. A note with a confirmed copy on Mastodon or Bluesky links directly to that post beside the timestamp and on its own page. Each such link is a [u-syndication](https://microformats.org/wiki/h-entry) property of the note. The [snapshot from Mage](../readme.md#cross-posting-notes) supplies the links. Notes without copies keep just the timestamp.

Write notes as usual. On each build [note-links.js](../config/filters/note-links.js) picks at most one connection per note, in this order.

1. A link in the note to a blog post, a bookmark, a saved URL or an existing Paintslam year.
2. A single blog post that links directly to the note.
3. An exact external URL shared with a single post published within six weeks either side of the note. The query and fragment must match. When several different posts qualify, the build leaves the suggestion out.

The same match supplies the small link on the note and the chronological list on the destination. For example, the [Bunny.net post](http://127.0.0.1:4317/blog/migrating-an-eleventy-site-to-bunnynet/#notes-along-the-way) quotes the image, blog and photo site updates. Each quote links to the original note. These quotations sit outside the post’s h-entry and search content. No extra tags, front matter, browser script or social API are needed.

## From the archives

Below the reading paths, [From the archives](http://127.0.0.1:4317/#from-the-archives) starts with the oldest surviving post. The first **Shuffle** click fetches [the post index](http://127.0.0.1:4317/archive/posts.json). Subsequent clicks reuse the index in memory for that page visit. Each post appears once per round, and a fresh round avoids repeating the last selection. If the request fails, the current post stays visible and the button offers a retry. Without JavaScript the original post remains readable and the button stays hidden.

## Paintslam

The [painting diary](http://127.0.0.1:4317/paintslam/) redirects to the latest year with an entry in the [hobby snapshot](../data/hobby.json). Rebuilding after a sync updates the redirect and recalculates the totals. Each row in the painting archive covers January to December. The numbers link directly to months such as [January 2022](http://127.0.0.1:4317/paintslam/2022/#month-2022-01). The diary shows the latest work first. Expand the table for the original order and the running total after each batch.

The optional opening phrases in [paintslam.js](../config/filters/paintslam.js) are keyed by the date of the last painting session. When a later entry arrives, the page uses its name and date in a short factual introduction until you write a new phrase. Year and month links and the table work without JavaScript. Each year also features [Back to the painting table](http://127.0.0.1:4317/paths/#miniatures) and [Too. Damn. Many.](http://127.0.0.1:4317/paths/#hobby-backlog), using their introductions from the reading paths archive.

## The archive as a source

The [June 2005 screenshot](../src/assets/images/pixel-meadow/june-2005.jpg) shows five posts. The four recovered posts live alongside the fifth in [`src/posts/`](../src/posts/) and appear in the regular May and June archives. The design preview links each title to its blog page and each “Original” link to its position in the screenshot.

The same Eleventy collections supply HTML, [post metadata](http://127.0.0.1:4317/archive/posts.json), [bookmarks](http://127.0.0.1:4317/bookmarks/data.json) and the existing Atom, RSS and JSON feeds. [OPML](http://127.0.0.1:4317/follow/feeds.opml) imports one feed per stream. The downloads use canonical production URLs. A single author h-card sits inside each listing's h-feed, following [your parser investigation](../src/posts/2019-01-25-k-theme-mf2-markup-update.md). A complete post has its own h-entry, author, date, categories, URL and content.

## Run and review

`npm start` serves the site at [localhost:3000](http://localhost:3000/) and rebuilds it as you edit. `npm run build` writes the production site to `dist/`. Run `npm run check` to verify that output.

For the unpublished comparison pages, use `npm run design` on port 4317. The alternate entry point adds the historical homepage, its screenshot and the branding proofs. It sets `noindex` throughout. To build and check that preview separately, run `npm run design:build` and `npm run design:check`. Keep `.cache/design/` and `.cache/serve/` local.

All three commands share the same templates, PostCSS and esbuild pipeline. The homepage embeds the compiled CSS. Other pages link to that same stylesheet. The head script reads the saved font preference before loading styles and only preloads Atkinson when selected. The build checks therefore expect zero unconditional font preloads. Paintslam adds its own CSS. Each compiled stylesheet and script has a content hash in its filename, so editing the diary styles leaves the other URLs intact. The search page waits for interaction before loading the index. Notes use the same UTC permalinks as the published site.

The supplied PNGs and screenshot are unmodified. Chris confirmed the current use of the outlined Podium wordmark on the site and social covers on 24 December 2026.

The [Former URL map](../config/identity/redirects.js) drives redirects and backlinks. The restored `/rewriting-history/` and `/2021/05/21/summer-of-certifications/` addresses and earlier redirects recovered 29 Post-to-Post relationships. The obsolete imprint has been removed.

Four historical targets have no verified surviving copy. The [checker](../helpers/check-links.js) records the exact source and target for each. Remove its exception when the target is recovered or the source link changes.

- `/2004/11/21/minor-site-tweaks/`
- `/blog/watched-john-wick-2014/`
- `/blog/bookmarked-how-to-start-your-own-little-directory-on-wordpress-for-free/`
- `/tag/book-unboxing`
