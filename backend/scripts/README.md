# Backend Operational & Maintenance Scripts

CLI utilities for database migrations, development/cloud seeding, legacy import preparation, environment preflight verification, integration test execution, and unified worker supervision.

## Files

| Script | Purpose & Key Exports / Flags | npm Script |
| --- | --- | --- |
| `migrate.ts` | Runs `prisma migrate deploy`; optionally verifies and adopts pre-existing `import_sources`/`catalog_works` staging tables (`--adopt-staging`). | `npm run db:migrate` |
| `migrate-test.ts` | Asserts `TEST_DATABASE_URL` ends in `_test` via `assertTestDatabase`, then invokes `migrate.ts --adopt-staging`. | `npm run db:migrate:test` |
| `seed-dev.ts` | Idempotent development/cloud data seeder (`runDevSeed`, `runDryRun`, `buildNovelInventory`, `assertSafeDatabaseUrl`, `assertCloudSeedConfig`). Flags: `--dry-run`, `--cloud-s3` (requires `ALLOW_CLOUD_SEED=true`), `--chapters=<n>`, `--no-sample-chapters`, `--no-author-access`, `--no-admin`, `--no-author-passwords`. | `npm run db:seed:dev`, `npm run db:seed:cloud` |
| `seed-public-policies.ts` | Loads [`content/public-policies.json`](../content/public-policies.json) and calls `seedPublicPolicies` to initialize `rules` and `privacy` policies. | `npm run db:seed:policies` |
| `prepare-import.ts` | Exports `prepareImport(sourceRoot, outputRoot)` to validate and copy source JSON fixtures from `frontend/data` into `storage/import/sources` (excluding demo credentials) with SHA-256 manifest generation. | `npm run data:prepare` |
| `import.ts` | Reads `storage/import/sources` and imports `public/catalog.json` into `import_sources` and `catalog_works` using `prisma/import-baseline.sql` (`--dry-run` skips DB writes). | `npm run data:import`, `npm run data:check` |
| `check-uc31-environment.ts` | Exports `checkUc31Environment` to validate isolated `*_test` DB, `loadConfig`, AWS media env vars, approved `content/author-terms.json`, CloudFront RSA key, S3 bucket versioning/public-access block, and SQS DLQ redrive policies. | `npm run check:uc31` |
| `test-integration.ts` | Asserts `TEST_DATABASE_URL` and runs all `test/<feature>/*.test.ts` suites sequentially (`--test-concurrency=1`). | `npm run test:integration` |
| `workers-all.ts` | Unified supervisor (`runSupervisor`, `CONTINUOUS_WORKERS`, `SCHEDULED_WORKERS`) managing the 4 continuous workers (`media:worker`, `chapters:publication-worker`, `chapters:import-worker`, `auth:reset-worker`) with restart backoff (`5_000` ms) and 3 scheduled maintenance workers (`library:rating-worker` every 15m, `reading:maintenance` and `rankings:maintenance` every 1h). | `npm run workers:all` |
