# Reading Tests (`backend/test/reading`)

PostgreSQL integration tests for UC6.2 reading tickets, view/completion activity tracking, anti-abuse quarantine and admin review, reading history, retention maintenance, and OpenAPI response contracts.

## Key Test Files

- `helpers.ts` — `readingFixture(medium)` creating a published work/chapter with `start(...)` (ticket issuance), `event(...)` (`POST /api/v1/reading/events`), and `metrics()` helpers.
- `abuse.test.ts` — Persistent quota decisions (`429`) that never block public chapter reads, plus distinct-chapter burst quarantine without banning.
- `activity.test.ts` — Server-side minimum ticket age admission, retry/tab/completion deduplication, UTC midnight ticket boundaries, and actor-visibility rollback races.
- `concurrency-review.test.ts` — Consistent user-lock ordering across reciprocal completions, cyclic ticket/event retention vs work hard-delete ordering, lock-free history reads during bulk deletes, and `user -> work` lock ordering during `guest-view` / `admin-review`.
- `history.test.ts` — Account-isolated reading history, monotonic progress updates without crediting achievements, soft-delete/restore, and wrong-chapter relation rejection.
- `published.test.ts` — Safe-mode protection, post-signing comic page visibility rechecks, and consistent chapter/neighbor snapshots during concurrent insertion.
- `response-contracts.test.ts` — Live HTTP envelopes for discovery metadata and reading activity errors validated against `docs/openapi.yaml`.
- `retention.test.ts` — Preserving lifetime work totals and daily actor achievements after `ReadingRetentionWorker` cleanup and work deletion.
- `review.test.ts` — Admin quarantine review (`accept`/`reject`), original UTC attribution preservation, and single-credit guarantees.
- `review-fixes.test.ts` — IP gateway counting unsuccessful requests/retries, `READING_TRUSTED_PROXIES` enforcement, and lock-free history pagination.
- `tickets.test.ts` — Issuing private opaque actor-bound tickets without prematurely counting a view.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `readingFixture`.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only reading tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/reading/*.test.ts
```
