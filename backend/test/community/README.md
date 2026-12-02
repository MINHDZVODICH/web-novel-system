# Community Regression Tests (`backend/test/community`)

Targeted PostgreSQL integration regression tests for post listing, reply visibility counts, target validation, notification links, and work-deletion retention behavior.

## Key Test Files

- `retained-discussion.test.ts` — Regression suite verifying:
  - `GET /posts` returns root posts only when `parentId` is omitted and selects replies when `parentId` is supplied.
  - `replyCount` agrees strictly with the canonical visibility predicate.
  - Paired `targetType`/`targetId` input validation.
  - Reply notification `href` values resolve to reachable novel/comic/chapter routes without `#` anchors.
  - Missing or deleted targets fail closed with `404` without emitting fallback notifications.
- `work-deletion-retention.test.ts` — Verifies that hard-deleting a work retains polymorphic discussion records in PostgreSQL while community APIs hide them safely and notification inbox entries preserve historical text/href.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `createPublishedFixture` / `createHttpHarness`. Note that `backend/scripts/test-integration.ts` does not list `community` in its directory array, so run this suite explicitly.

From `backend/`:

```bash
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/community/*.test.ts
```
