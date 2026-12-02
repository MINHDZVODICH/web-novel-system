# Lists Regression Tests (`backend/test/lists`)

Deterministic PostgreSQL concurrency and error-handling tests for reading-list slug generation.

## Key Test Files

- `concurrent-slug.test.ts` — Verifies:
  - Deterministic concurrent list creation forcing a real PostgreSQL `P2002` slug conflict and retrying without returning `503`.
  - `isListSlugConflict` narrows specifically to the `ReadingList` slug unique constraint.
  - Exhausted slug retries map to `409 CONFLICT_409`.
  - Unrelated errors during list creation propagate without retry.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `createSessionFixture`. Note that `backend/scripts/test-integration.ts` does not list `lists` in its directory array, so run this test explicitly.

From `backend/`:

```bash
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/lists/*.test.ts
```
