# Integration Suite — Community, Lists, Notifications & Support (`backend/test/integration`)

End-to-end Nest HTTP integration tests for the production `AppModule` wiring of `CommunityModule`, `ListsModule`, `NotificationsModule`, and `SupportModule` against PostgreSQL.

## Files

- `w3-harness.ts` — `createW3Harness()` asserting that production `AppModule.register()` mounts `CommunityModule`, `ListsModule`, `NotificationsModule`, and `SupportModule`, booting `createApp` against `TEST_DATABASE_URL` with `MutableClock` and `FakeCredentialProvider`, and providing `registerUser("member" | "admin")`.
- `community.test.ts` — Comments/reviews, reply notifications, votes, saved posts, reports, blocked-user/nested-reply restrictions, target visibility enforcement after work hide/chapter unpublish/block, owner `PATCH`/`DELETE` routes, and fail-closed post attachment validation.
- `lists.test.ts` — Reading list CRUD, optimistic `expectedVersion` conflicts, two-user public/private visibility, list items, and saved lists.
- `notifications.test.ts` — Fake-token denial, notification ownership isolation, read/unread filtering, single mark-read, and batch mark-read.
- `support.test.ts` — Public contact submission rate limiting (`429`), non-admin/fake-token denial on admin endpoints, and admin versioned contact/feedback review.
- `.gitkeep` — Historical directory placeholder retained alongside the test files.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`).

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only this directory
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/integration/*.test.ts
```
