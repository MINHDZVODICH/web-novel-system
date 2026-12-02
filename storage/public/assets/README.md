# Public Assets (`storage/public/assets`)

Static web and seed media directory for **NovelVerse**.

- **Frontend serving:** Served by the Next.js route handler [`frontend/app/assets/[...file]/route.ts`](../../../frontend/app/assets/%5B...file%5D/route.ts) at `/assets/*` (with `/assets.zip` rewritten to `/assets/assets.zip` in `frontend/next.config.ts`).
- **Backend development bridge:** Resolved via `LocalAssetBridgeMediaStorage` (`local:assets/...` keys) when `LOCAL_ASSET_BRIDGE=true` in development/test.
- **Cloud S3 seeding:** Uploaded to S3 `verified/{assetId}/{sha256}.{ext}` by `backend/scripts/seed-dev.ts --cloud-s3` (`npm --prefix backend run db:seed:cloud`).

## Top-Level Files

- `favicon.svg` & `novelverse.svg` — Application icons and vector logo marks.
- `_app-immutable-assets-inter-latin-wght-normal.Dx4kXJAl.woff2` & [`INTER-LICENSE.txt`](INTER-LICENSE.txt) — Bundled Inter webfont and SIL Open Font License 1.1.
- `assets.zip` — Bundled static asset archive.
- `avatars-*.webp`, `novels-*-cover_200.webp`, `series-*-cover_{200,400}.webp`, `the-boxer-banner.webp` — Top-level avatar, cover, and banner WebP assets.

## Asset Subdirectories

| Subdirectory | File Count | Purpose |
| --- | --- | --- |
| `chikari-novels/` | 100 `.webp` files | Novel cover images captured by `frontend/scripts/capture-novels.mjs` and referenced by `chikari-novels.json` / `seed-dev.ts`. |
| `dev-covers/` | 134 `.jpg` files | Compliance-normalized JPEG covers (`>= 600x800`) generated and cached by `backend/scripts/seed-dev.ts` (`<slug>.<sha16>.jpg`). |
| `name-fonts/` | 32 files (`.woff2` + `-OFL.txt`/`-LICENSE.txt`) | Profile display-name webfonts and licenses fetched by `frontend/scripts/prepare-name-fonts.mjs` for `frontend/app/name-fonts.css`. |
| `public/` | 790 image files | Public UI avatars, banners, covers, and reader page images fetched by `frontend/scripts/prepare-public-ui.mjs`. |
