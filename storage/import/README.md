# Import Staging (`storage/import`)

Staging area bridging captured frontend reference JSON data (`frontend/data/`) and backend import/seeding workflows.

## Contents

| Path | Purpose |
| --- | --- |
| [`canonical-model-mapping.json`](canonical-model-mapping.json) | Mapping from source catalog keys (`medium:slug`) to deterministic `workId` UUIDs, `serverSlug`, `medium`, and `title`, written by `backend/scripts/seed-dev.ts` when committing a local dev seed. |
| [`manifests/`](manifests/README.md) | Integrity manifest (`sources.json`) listing staged source JSON paths, SHA-256 checksums, and byte counts. |
| [`sources/`](sources/README.md) | Credential-stripped JSON source snapshots prepared for `backend/scripts/import.ts`. |

## Related Backend Commands

```powershell
npm --prefix backend run data:prepare   # Stage frontend/data -> storage/import (prepare-import.ts)
npm --prefix backend run data:check     # Dry-run validate storage/import/sources (import.ts --dry-run)
npm --prefix backend run data:import    # Load validated sources into PostgreSQL import tables
```
