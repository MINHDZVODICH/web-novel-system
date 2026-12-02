# `frontend/data/public/chikari`

Captured real data snapshots fetched from `https://chikari.moe` for the novel catalog, AI Story Advisor, and sample user styling.

| File | Contents |
| --- | --- |
| `chikari-novels.json` | `100` novels (`books` array + keyed `details` map), captured `2026-11-09T12:46:10.992Z` from a library total of `2253`; includes cover paths under `/assets/chikari-novels/`, synopses, authors, genres, tags, statuses, ratings, and chapter preview metadata |
| `chikari-users.json` | `100` public user profiles from `/api/leaderboard?metric=rep&limit=100`, captured `2026-11-09T12:59:16.418Z` with avatar/banner URLs and username color/font/avatar styles |

Refresh commands from `frontend/`:
- `npm run capture:novels` (`scripts/capture-novels.mjs`) updates `chikari-novels.json`.
- `node scripts/capture-users.mjs` updates `chikari-users.json`.
