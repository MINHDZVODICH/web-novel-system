# Frontend data files

These files are local frontend inputs, not database tables.

| Directory | Contents |
| --- | --- |
| `chikari/` | Recently captured real data: `chikari-novels.json` (100 novels) and `chikari-users.json` (100 public profiles). Each includes source and capture time. |
| `reference/` | Earlier captured/transformed catalog, authors, details, lists, people, policies and reader reference data still used by existing screens. Some files include preview or reference content; this directory is not a current live mirror. |
| `demo/` | Demo login accounts and demo ownership assignments still required by existing account, admin and leaderboard behavior. These are not real Chikari account credentials or authorship records. |

Refresh novels from `frontend/` using `npm run capture:novels`; refresh users using `node scripts/capture-users.mjs`. Both write to `chikari/`. Legacy preparation scripts write to `reference/`.

Community routes, components and their snapshot have been removed. Admin feedback no longer seeds example entries. Do not delete `reference/` or `demo/` until their remaining imports and behavior are replaced.
