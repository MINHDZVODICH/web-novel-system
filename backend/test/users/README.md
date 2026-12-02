# Users Tests (`backend/test/users`)

PostgreSQL integration and concurrency tests for user accounts, password change/reset outbox flows, profile appearance/media, author terms & restrictions, social follow/block privacy, and publication status warning preferences.

## Key Test Files

- `account-social-admin.test.ts` — Password change rotation and session/cookie revocation, AES-GCM reset outbox dispatch/rate limiting/deadlettering after 5 failures, public/admin profile appearance visibility, versioned settings concurrency, follow/block, and admin status guards.
- `author-access.test.ts` — Idempotent author-terms acceptance/audit, stale/unaccepted terms rejection, admin-role preservation, permanent restriction and revoked-grant enforcement, post-auth write-restriction blocking, and missing-policy fail-closed behavior.
- `social-privacy-concurrency.test.ts` — Follower/following private-profile and bidirectional block filtering, deterministic lock-order and barrier-synchronized follow-vs-block interleavings, `P2002` conflict handling (`409` vs `503`), optional-auth expired-bearer fallback, and `resolveProfileMediaUrls` signing.
- `status-warning-preferences.test.ts` — Per-account, per-target (`completed`/`hiatus`) persistence of publication-status warning dismissals across sessions.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `createHttpHarness` and `FakeCredentialProvider`.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only users tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/users/*.test.ts
```
