# Policy Tests & Browser Fixtures (`backend/test/policies`)

Integration tests for public `rules`/`privacy` policy reads, seeding, admin updates, OpenAPI envelopes, plus browser-fixture helpers for frontend UC13.3 Playwright runs.

## Files

- `fixtures.ts` — `blocks`, `backupPolicies(db)`, and `putPolicy(db, slug, content, version)` test helpers.
- `policy-read.test.ts` — Public `rules`/`privacy` reads without caching, fail-closed handling for missing/oversized/malformed DB rows, `POLICY_503` secret redaction on PostgreSQL connection refusal, DTO mapper validation, and strict block-tag typing.
- `policy-seed.test.ts` — Idempotent `seedPublicPolicies` baseline copying, concurrent serialization, `author-terms` preservation, v7/inconsistent-revision rollback, and isolated CLI runs.
- `response-contracts.test.ts` — Live HTTP responses for valid, missing, and unknown policy slugs verified against OpenAPI envelopes.
- `w3-admin-policies.test.ts` — Admin policy updates enforcing DB `admin` role, optimistic `expectedVersion`, revision history retention, and baseline restoration.
- `browser-server.ts` — Builds and serves the production `frontend` Next.js app (`127.0.0.1:3113`) backed by `createHttpHarness` and sentinel `rules`/`privacy` DB fixtures for UC13.3 browser/BFCache tests, with backup/restore handling.
- `browser-fixture-cli.ts` — CLI utility (`restore`, `verify-restored`, `inspect`, `update-sentinel`) operating on `TEST_DATABASE_URL` and a backup JSON file (`UC133_POLICY_FIXTURE_FILE`).

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`). Do not run UC13.3 browser fixture tools concurrently with `test:integration`, as both mutate the `rules`/`privacy` rows in `TEST_DATABASE_URL`.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only policy tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/policies/*.test.ts

# Restore a backup after an interrupted UC13.3 browser run
node --env-file=.env.uc31-test --import tsx test/policies/browser-fixture-cli.ts restore /absolute/path/to/uc133-backup-RUNID.json
```
