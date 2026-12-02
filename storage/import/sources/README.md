# Import Sources (`storage/import/sources`)

Sanitized JSON snapshots staged from `frontend/data/` by [`backend/scripts/prepare-import.ts`](../../../backend/scripts/prepare-import.ts) and consumed by [`backend/scripts/import.ts`](../../../backend/scripts/import.ts). Staging rejects symlinks, excludes `demo-(account|admin).json`, and aborts if credential fields (`password`, `passwordHash`, `accessToken`, `refreshToken`, etc.) appear anywhere in the JSON tree.

## Files & Subdirectories

| Path | Purpose |
| --- | --- |
| [`.gitkeep`](.gitkeep) | Keeps the directory tracked in Git. |
| [`catalog.json`](catalog.json) | Home discovery sections and featured work cards. |
| [`periods.json`](periods.json) | Period-based ranking snapshots (e.g., `Trending` daily series lists). |
| [`the-boxer.json`](the-boxer.json) | Full work metadata fixture for *The Boxer*. |
| [`the-boxer-chapters.json`](the-boxer-chapters.json) | 128-chapter listing fixture for *The Boxer*. |
| [`public/`](public/README.md) | Detailed public catalog, author, reader, review, list, and info-page snapshots (`public/catalog.json` is the primary input for `import.ts`). |
