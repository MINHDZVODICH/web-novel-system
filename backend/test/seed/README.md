# Seed Script Tests (`backend/test/seed`)

Unit and PostgreSQL integration tests for `backend/scripts/seed-dev.ts` covering URL safety guards, dry-run catalog discovery, deterministic ID/ownership protection, two-run idempotency, and `LocalAssetBridgeMediaStorage` parity.

## Key Test Files

- `seed-dev.test.ts` — Verifies:
  - `assertSafeDatabaseUrl` and `redactUrl` rejecting missing URLs, non-localhost hosts, non-`54511` ports, and non-whitelisted DBs without leaking passwords.
  - `extractRealAssetMetadata` image dimensions/bytes/SHA-256 verification and corrupt-file rejection.
  - `runDryRun` offline novel catalog discovery without fake chapter bodies or fake ready S3 objects.
  - ID collision, owner-reassignment, and author-linkage protection (`resolveOrCreateWork`, `resolveOrCreateAuthor`, `runDevSeed`).
  - `noCommit` rollback leaving repository mapping files untouched.
  - Two-run `runDevSeed` idempotency on `TEST_DATABASE_URL` (fixture-based and full inventory), `LocalAssetBridgeMediaStorage` byte parity, HTTP API reads, and `slugifyTag` / `buildNovelInventory` tag linking.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) for the database and `createHttpHarness` assertions in `seed-dev.test.ts`. Note that `backend/scripts/test-integration.ts` does not list `seed` in its directory array, so run this suite explicitly.

From `backend/`:

```bash
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/seed/*.test.ts
```
