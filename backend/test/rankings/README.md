# Rankings Tests (`backend/test/rankings`)

PostgreSQL integration tests for UC6.7 reader/author/work leaderboards, daily view buckets, snapshot storage, cursor pagination, post-signing privacy revalidation, cleanup workers, and OpenAPI response contracts.

## Key Test Files

- `helpers.ts` — Re-exports `readingFixture` as `rankingsFixture`, `utcDay`, and `daily(db, id, day)` bucket query helper.
- `board-fixtures.ts` — `peopleBoardFixture(count)` and `workBoardFixture()` helpers seeding BigInt achievement/view fixtures and scoping board candidate queries.
- `daily-migration.test.ts` — Isolated-schema SQL migration test for `202611130019_leaderboard_daily_views` backfill behavior (`recent=false|true`).
- `daily-view.test.ts` — Atomic daily view/completion increments across novel/comic guest/member retries, duplicate quarantine/accept attribution, 100-day retention boundaries, and deletion survival.
- `final-review.test.ts` — Late-month acceptance attribution, cursor survival across app restarts and UTC month rollovers, post-signing account lock revalidation, and concurrent retention vs activity updates.
- `leaderboard-http.test.ts` — `Member`-only board access, BigInt score serialization, literal search filtering with rank preservation, and completed-chapter multi-day attribution.
- `leaderboard-privacy.test.ts` — Page lookahead revalidation when items hide, fail-closed handling after top-item visibility races, featured safe-mode/live-title freshness, and revalidation around page mutations.
- `ranking-sources.test.ts` — `READING_RANKING_STATISTICS`, `RANKING_PEOPLE_ACCESS`, and `CATALOG_RANKING_ACCESS` queries over daily metrics without leaking private user fields.
- `response-contracts.test.ts` — Live HTTP responses for `/rankings/*` and `/rankings/featured` validated against `docs/openapi.yaml`.
- `snapshot-cleanup.test.ts` — Lease-fenced `SKIP LOCKED` cleanup preserving live snapshots, `410` mid-signing expiration handling, and lock-order compatibility with account deletion.
- `snapshot-store.test.ts` — Atomic snapshot persistence across app restarts, ownership/expiry/context checks, shared atomic quota enforcement, and DB mode constraint checks.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`). (DB-free cursor and period/order unit tests live in `backend/test/ranking-cursor.test.ts` and `backend/test/ranking-period-order.test.ts`.)

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only rankings tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/rankings/*.test.ts
```
