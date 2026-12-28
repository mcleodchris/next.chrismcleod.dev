# chrismcleod.dev

Eleventy builds the site from Markdown and committed snapshots in `data/`. Start with `CONTEXT.md` for content and naming rules, `.eleventy.js` for registration and `src/_layouts/` for page structure. Keep Likes and private design previews out of public output.

## Build and review

- Match `.github/workflows/check.yml` with Node 26, `export TZ=Europe/London` and `npm ci`. Run `npm test`, then `npm run build && npm run check` and `npm run design:build && npm run design:check`. These use local snapshots without tokens.
- `npm start` serves the site on port 3000. `npm run design` serves the private preview on 4317. Compare the same page, reading settings and viewport before and after. Use `/ideas/branding/` on the preview server for covers. Keep `.cache/`, `dist/` and captures out of Git.
- Use `config/identity/` for Slugs and URLs. Follow `docs/adr/` for renames. Preserve Former URLs in `redirectFrom`, adding them manually for renamed Bookmarks. Use `assetUrl` and `coverUrl` for hashed public files. `npm run og` changes tracked Posts and Preview images. Review those changes separately.

## Check publishing offline

Run `node --test helpers/check-deployment.test.js helpers/publish-site.test.js`. The mock release must pass every route in one round. A stale page script must block delivery even when the main bundles match. Retrying a saved upload must avoid repeating remote writes.

After a production build use `npm run sequoia:preview` to inspect proposed writes. Keep sync and deployment separate from verification. Read `docs/publishing.md` before touching recovery state or retrying an interrupted release.
