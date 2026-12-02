# Backend Test Suite (`backend/test`)

Tests for the NovelVerse backend (`node:test` executed via `tsx`).

## Directory Overview

- **Root unit & standalone tests (`test/*.test.ts`)** — DB-free unit, configuration, security, cache, rate-limit, cursor, transport, and helper specs run by `npm test`:
  - `cache-aside.test.ts` — `CatalogCacheService`, `CatalogHomeService`, `CatalogService`, `RankingsService`, and `ChapterDraftService` Redis cache-aside behavior, fail-open outage handling, and `POST /api/v1/internal/ai-rate-limit` / `InternalRateLimitController` checks.
  - `environment.test.ts` — `checkUc31Environment` readiness validation and secret-redaction checks using injected env/probes.
  - `prepare-import.test.ts` — Offline `prepareImport` repeatability, credential exclusion, and invalid-JSON rollback checks.
  - `ranking-cursor.test.ts` — `RankingCursorCodec` HMAC integrity/context binding and `RANKINGS_CURSOR_SECRET` validation.
  - `ranking-period-order.test.ts` — `rankingWindow` UTC boundaries and `rankCandidates` BigInt tie-breaking order.
  - `reading-policy.test.ts` — `loadReadingPolicy` configurable bounds validation.
  - `redis-rate-limit.test.ts` — `RedisService` fail-open degradation, `RateLimiterService` fallback, `TRUST_PROXY_HOPS` IP resolution, and `HealthController` readiness checks.
  - `security.test.ts` — `loadConfig` secret enforcement, `extractClientIp`, Nest auth/role guard wiring, `TRUST_PROXY_HOPS`, and `SesMailAdapter` / `SmtpMailAdapter` selection.
  - `seed-cloud-guard.test.ts` — `scripts/seed-dev.ts` cloud seed/S3 cover guards and `scripts/workers-all.ts` supervisor restart, scheduling, and shutdown behavior.
  - `transport.test.ts` — `frontend/shared/api/client` `apiRequest` query-array encoding and non-JSON upstream error handling.
  - `work-statistics-mapping.test.ts` — `mapWorkStatistics` BigInt-to-decimal string serialization and boundary validation.
- **Root harness (`test-server.ts`)** — Standalone Nest test server on `127.0.0.1:54601` backed by `FakeCredentialProvider`, an in-memory `TestMailSender`, loopback `/_test/*` password-reset helpers, and an isolated port `54511` wire test database (`/wire_auth_20261117_test` or `/wire_author_20261117_test`).
- **Feature & integration suites** — [`auth/`](./auth/README.md), [`catalog/`](./catalog/README.md), [`chapters/`](./chapters/README.md), [`community/`](./community/README.md), [`contracts/`](./contracts/README.md), [`helpers/`](./helpers/README.md), [`integration/`](./integration/README.md), [`library/`](./library/README.md), [`lists/`](./lists/README.md), [`live/`](./live/README.md), [`media/`](./media/README.md), [`policies/`](./policies/README.md), [`rankings/`](./rankings/README.md), [`reading/`](./reading/README.md), [`seed/`](./seed/README.md), [`users/`](./users/README.md).
- **Empty `.gitkeep` placeholder directories** — `contract/`, `fixtures/`, and `unit/` currently contain only `.gitkeep` placeholders (active contract specs live in `contracts/`, fixtures in `helpers/` and feature folders, and unit specs at `test/*.test.ts`).

## Running Tests

From `backend/`:

```bash
# Unit & standalone tests (test/*.test.ts, no database required)
npm test

# OpenAPI & module-boundary contract tests (test/contracts/*.test.ts)
npm run test:contracts
```

### Integration Suite Prerequisites (Docker Test PostgreSQL)

Integration tests enforce `assertTestDatabase` (`TEST_DATABASE_URL` must point to a PostgreSQL database whose name ends with `_test`). From `backend/`:

```bash
# Start isolated Postgres 17 container on 127.0.0.1:5433 (requires POSTGRES_TEST_PASSWORD)
docker compose -p uc31-author-backend-test --env-file .env.uc31-test -f compose.test.yaml up -d postgres-test

# Apply migrations to TEST_DATABASE_URL
node --env-file=.env.uc31-test --import tsx scripts/migrate-test.ts
# or with env already loaded:
npm run db:migrate:test

# Run sequential integration suite (--test-concurrency=1)
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts
# or with env already loaded:
npm run test:integration
```

`scripts/test-integration.ts` runs all `*.test.ts` files inside `policies`, `auth`, `users`, `media`, `catalog`, `chapters`, `library`, `reading`, `rankings`, and `integration`. Additional PostgreSQL-backed suites in `community/`, `lists/`, and `seed/` are invoked explicitly with `tsx --test` against `TEST_DATABASE_URL`.

### Live AWS Acceptance Suite

```bash
node --env-file=.env.uc31-live --import tsx scripts/check-uc31-environment.ts
UC31_LIVE=1 node --env-file=.env.uc31-live --import tsx --test test/live/uc31-live.test.ts
```
