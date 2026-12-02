# Library Tests (`backend/test/library`)

Integration tests for reader bookmarks, numerical ratings (`1–10` in `0.1` steps), reading lists/stats extensions, rating refresh aggregation, and account/work retirement cascades.

## Key Test Files

- `helpers.ts` — `libraryFixture()` wrapping `createPublishedFixture()` with a `call("read" | "bookmark" | "unbookmark" | "rate", ...)` helper for `/api/v1/me/{work-interactions,bookmarks,ratings}/{workId}`.
- `permissions.test.ts` — Public publication checks for bookmarking/rating while allowing private cleanup of existing state.
- `races.test.ts` — Atomic bookmark counting, competing `expectedVersion` serialization, rollback atomicity, and Hide-before-admission races.
- `rating-refresh.test.ts` — Generation-guarded rating refresh ensuring stale workers never overwrite newer aggregates or drop final rating removals.
- `retirement.test.ts` — Hard work-delete cascades on library state and preventing new votes after account revocation.
- `review-fixes.test.ts` — Multi-batch rating refresh cycling (visiting failed works once per cycle) and atomic bookmark/rating reconciliation on account deletion.
- `state.test.ts` — Independent `expectedVersion` preservation across bookmark/rating updates, no-op preservation, and tombstones.
- `w3-library-extensions.test.ts` — Extended library list, stats, atomic batch operations, import/export, and reading history delete/restore endpoints.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `libraryFixture` / `createPublishedFixture`.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only library tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/library/*.test.ts
```
