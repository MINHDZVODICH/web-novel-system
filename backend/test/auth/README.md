# Auth Tests (`backend/test/auth`)

Integration and concurrency tests for authentication, credential recovery, session rotation, password-reset outbox fencing, cookie/origin policies, and schema health.

## Key Test Files

- `cookie-origin.test.ts` — Refresh cookie persistence without body token leakage, `Origin` / JSON enforcement on cookie mutations, production `__Secure` cookie naming, and OAuth origin validation.
- `credential-recovery.test.ts` — Concurrent password-reset token conflict handling (`409`) and fail-closed behavior after ambiguous credential writes.
- `outbox-fencing.test.ts` — Password-reset outbox lease fencing preventing stale workers from overwriting reassigned leases, dispatched state, or retry attempts.
- `postgres-credential-provider.test.ts` — Salted `scrypt` password hashing and full registration, login, password change, and reset flows against PostgreSQL (`TEST_DATABASE_URL`).
- `registration-login.test.ts` — Deferred ready-state finalization, idempotent retry recovery, credential generation checks, normalized login identifiers, and locked-account responses (`403` vs `401`).
- `registration-recovery.test.ts` — Recovery across pre-create, post-create, `already_exists`, concurrent conflicting passwords (`409`), DB save failures, and post-finalization read failures.
- `schema-health.test.ts` — PostgreSQL schema table/column invariants (no password column on `users`), `assertTestDatabase`, `/health/ready` error redaction, staging-table preservation across migrations, DB role constraints, and `JWT_SIGNING_KEY` validation.
- `sessions.test.ts` — Access JWT 900s expiry, refresh rotation without family extension, token-reuse family revocation, parallel refresh safety, logout invalidation, account lock/generation invalidation, and foreign JWT rejection.
- `token-invalidation.test.ts` — Invalidating outstanding sibling password-reset tokens after reset completion or authenticated password change.
- `wire-diagnostic.test.ts` — Bounded diagnostic check for baseline registration and `503` recovery state in PostgreSQL.

## Prerequisites & Running

All files in this directory require an isolated `*_test` PostgreSQL database via `TEST_DATABASE_URL` (most use `createHttpHarness` and `FakeCredentialProvider`, while `postgres-credential-provider.test.ts` and `schema-health.test.ts` also exercise PostgreSQL directly).

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only auth tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/auth/*.test.ts
```
