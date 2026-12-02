# `frontend/scripts`

Operational launcher scripts, OpenCode container/pairing helpers, snapshot capture scripts, and Node unit test scripts.

## Runtime, AI Engine & Evaluation

| Script | Purpose | Package Script |
| --- | --- | --- |
| `start-with-pairing.mjs` | Starts the pairing helper alongside `next dev --webpack` or `next start` on `127.0.0.1:3001` | `npm run dev`, `npm run start` |
| `opencode-pair-helper.mjs` | Local pairing and OAuth callback bridge on `127.0.0.1:43127` controlling `novel-ai-engine` (`opencode`) | `npm run pair:helper` |
| `opencode-pair-helper.test.mjs` | `node:test` unit suite for pairing validation, compose commands, and OAuth forwarding | `npm run test:pair-helper` |
| `check-opencode-container.mjs` | Verifies OpenCode container read-only root/workspace, user UID/GID, and mount isolation | `npm run ai:check` |
| `check-opencode-container.test.mjs` | `node:test` unit suite for container inspection checks | `npm run test:ai-container` |
| `evaluate-story-advisor.mjs` | Manual evaluation script running `tests/fixtures/story-advisor-100.json` intent checks against the live OpenCode container | — (`node scripts/evaluate-story-advisor.mjs`) |

## Snapshot Capture & Data Preparation

| Script | Purpose | Package Script / Invocation |
| --- | --- | --- |
| `capture-novels.mjs` | Captures 100 novels and cover images from `chikari.moe` into `data/public/chikari/chikari-novels.json` | `npm run capture:novels` |
| `capture-novels.test.mjs` | `node:test` unit suite for `normalizeNovel` | `npm run test:novel-capture` |
| `capture-users.mjs` | Captures 100 reputation leaderboard profiles into `data/public/chikari/chikari-users.json` | `node scripts/capture-users.mjs` |
| `capture-periods.mjs` | Captures `data/periods.json`, `data/the-boxer.json`, `data/the-boxer-chapters.json`, and assets | `node scripts/capture-periods.mjs` |
| `prepare-data.mjs` | Generates `data/catalog.json`, `research/asset-sources.json`, and downloads base assets | `node scripts/prepare-data.mjs` |
| `prepare-authors.mjs` | Generates `data/public/reference/authors.json` from `chikari.moe` author endpoints | `node scripts/prepare-authors.mjs` |
| `prepare-public-ui.mjs` | Normalizes captured API data and missing assets into `data/public/reference/` | `node scripts/prepare-public-ui.mjs` |
| `prepare-info-pages.mjs` | Extracts `rules` and `privacy` policy blocks into `data/public/reference/info-pages.json` | `node scripts/prepare-info-pages.mjs` |
| `prepare-name-fonts.mjs` | Downloads profile display fonts/OFL licenses and writes `app/name-fonts.css` | `node scripts/prepare-name-fonts.mjs` |

## Public Route Discovery & Coverage Scripts

Scripts for offline route/bundle capture and coverage reporting against `research/public-coverage/` and `research/implementation/`:
- `discover-public-routes.mjs`
- `fetch-public-bundles.mjs`
- `complete-public-bundles.mjs`
- `fetch-public-api-snapshots.mjs`
- `materialize-public-captures.mjs`
- `build-public-coverage-report.mjs`
- `report-public-implementation.mjs`
