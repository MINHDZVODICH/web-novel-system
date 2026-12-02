# NovelVerse AWS Deployment & Final Report Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prepare the NovelVerse application codebase (ElastiCache Redis, proxy IP trust, flexible public OpenCode AI proxy, worker supervisor, Cloud S3 seeding), author the 4-stack AWS CloudFormation Option 2 infrastructure, deploy and capture live AWS test evidence in `ap-southeast-1`, and align/rewrite the final Cloud Computing course report.

**Architecture:** Option 2 hybrid compute in `ap-southeast-1`: CloudFront default HTTPS distribution (`*.cloudfront.net`) sits in front of an origin-restricted ALB (routing `/api/v1/*` and `/health/*` to ECS Fargate `backend`, and `/*` plus `/opencode/*` to ECS Fargate `frontend`) and serves `/verified/*` directly from private versioned S3 via Origin Access Control and signed URLs. Private ECS EC2 Auto Scaling instances with encrypted `gp3` EBS volumes host background workers and the OpenCode AI container, backed by RDS PostgreSQL 17, ElastiCache Redis, SQS, Lambda `image-verifier`, SES, Secrets Manager, CloudWatch, CloudTrail, and AWS Budgets.

**Tech Stack:** NestJS 11, TypeScript, Prisma 7.10.1, PostgreSQL 17, `ioredis`, Next.js 16, React 19, `@aws-sdk/client-ssm`, `@aws-sdk/client-s3`, `@aws-sdk/client-sqs`, `@aws-sdk/client-ses`, AWS CloudFormation, Docker, OpenCode `2.2.6`, Python (`python-docx`, PlantUML via Kroki).

**Spec:** [2026-11-22-aws-deployment-design.md](file:///F:/N%C4%83m%203/CC/web-novel-system/docs/superpowers/specs/2026-11-22-aws-deployment-design.md)

## Global Constraints

- Target AWS Region is `ap-southeast-1`; public edge uses CloudFront default domain (`https://<dist>.cloudfront.net`, no Route 53 purchase).
- Network VPC uses `10.20.0.0/16` across 2 AZs (`10.20.1.0/24`, `10.20.2.0/24` public; `10.20.11.0/24`, `10.20.12.0/24` private app; `10.20.21.0/24`, `10.20.22.0/24` isolated data), defaulting to `NatGatewayCount=1` + free S3 Gateway Endpoint.
- `NODE_ENV=production` in `backend/src/config/env.ts` strictly prohibits `LOCAL_ASSET_BRIDGE` and requires 64-hex `RESET_TOKEN_OUTBOX_KEY`, S3, SQS, and CloudFront signing parameters.
- Lambda `image-verifier` uses `sharp` native binaries and must be built inside Linux `x86_64` (`node:22`) before packaging for `nodejs22.x`.
- Local Docker Compose workflow and all existing tests must continue passing when AWS/Redis env vars (`REDIS_URL`, `OPENCODE_INTERNAL_URL`, `ALLOW_CLOUD_SEED`) are unset.
- OpenCode AI (`/opencode/*`) is open to guests and members with real-IP Redis rate limiting on session/prompt creation, allowlisted routes only, and unauthenticated access to `/api/integration/*` and `/auth/connect/*` strictly blocked.
- All deployed report diagrams and final `.docx` prose must match actual AWS resources and follow `/humanizer` rules (zero em dashes, en dashes, curly quotes, or decorative bold-colon labels).

## Review Focus

1. **Redis Outage During Live Traffic:** `RedisService` and `RateLimiterService` must degrade fail-open on cache misses (returning `null` -> fallback to RDS) and fall back to the local in-memory `Map` for rate checks on Redis errors, rather than throwing `500` on catalog/home/reset calls. Pinned to Task 1 & Task 2 tests.
2. **Unauthenticated Mutation / Traversal on `/opencode/*`:** Requests targeting `/opencode/api/integration/*`, `/opencode/auth/connect/*`, or path-traversal segments (`..`, encoded `%2e%2e`) without verified `admin` role must return `403`, and guest burst calls exceeding rate limit on `POST /opencode/api/session*` must return `429`. Pinned to Task 4 tests.
3. **Model Drift Away From `gpt-6-luna`:** When `/opencode/api/model` omits `gpt-6-luna` or returns a different enabled model/variant (including empty variant `""`), `resolveTranslationModel` and `matchesModel` must switch cleanly to the active enabled model without rejecting responses. Pinned to Task 4 tests.
4. **Cloud Seed Safety vs Broken `local:assets/` Covers:** Default `seed-dev.ts` must continue rejecting non-loopback `DATABASE_URL`; `--cloud-s3` without `ALLOW_CLOUD_SEED=true` must abort; valid `--cloud-s3` must store `verified/{assetId}/{sha256}.{ext}` in `media_assets.verified_object_key` rather than `local:assets/...`. Pinned to Task 3 tests.
5. **CloudFront + ALB Multi-Hop `trust proxy` Resolution:** When `TRUST_PROXY_HOPS=0`, spoofed `X-Forwarded-For` must be ignored; when `TRUST_PROXY_HOPS=2`, Express `req.ip` behind two proxy hops must resolve the real viewer IP rather than the proxy IP. Pinned to Task 1 tests.

---

### Task 1: Backend `RedisService`, Distributed `RateLimiterService`, `TRUST_PROXY_HOPS`, and Health Readiness

**Files:**
- Modify: `backend/package.json` (add `"ioredis": "^5.4.2"`)
- Modify: `backend/src/config/env.ts` (add `redisUrl?: string`, `trustProxyHops: number`, `internalProxySecret?: string` to `AppConfig` and `loadConfig`)
- Create: `backend/src/core/cache/redis.service.ts`
- Create: `backend/src/core/cache/redis.module.ts`
- Modify: `backend/src/app.module.ts` (import `RedisModule`)
- Modify: `backend/src/app.factory.ts:13-42` (configure `app.set("trust proxy", config.trustProxyHops)` when `> 0`)
- Modify: `backend/src/core/rate-limiter/rate-limiter.service.ts:1-66` (inject `@Optional() RedisService`, make `checkLimit` async)
- Modify: `backend/src/features/auth/password-reset.service.ts:67-79` (`await this.limiter.checkLimit(...)`)
- Modify: `backend/src/core/health/health.controller.ts:1-22` (`/health/ready` adds `redis` status)
- Test: `backend/test/redis-rate-limit.test.ts`
- Modify: `backend/test/security.test.ts` (add `TRUST_PROXY_HOPS` test)

**Interfaces:**
- Produces in `RedisService`:
  - `status(): "disabled" | "connected" | "degraded"`
  - `getJson<T>(key: string): Promise<T | null>`
  - `setJson(key: string, value: unknown, ttlSeconds: number): Promise<void>`
  - `getNumber(key: string, fallback: number): Promise<number>`
  - `bumpCounter(key: string): Promise<number>`
  - `incrementWindow(key: string, windowMs: number): Promise<{ count: number; ttlMs: number } | null>`
- Produces in `RateLimiterService`:
  - `async checkLimit(key: string, maxRequests: number, windowMs: number): Promise<RateLimitCheckResult>`

- [ ] **Step 1: Write failing unit tests for `RedisService` fail-open, `RateLimiterService` Redis/fallback parity, and `TRUST_PROXY_HOPS` proxy IP parsing**

Create `backend/test/redis-rate-limit.test.ts`:
```ts
import assert from "node:assert/strict";
import { test } from "node:test";
import request from "node:supertest"; // or node:http fetch on ephemeral listener matching existing backend tests
import { RedisService } from "../src/core/cache/redis.service";
import { RateLimiterService } from "../src/core/rate-limiter/rate-limiter.service";
import { loadConfig } from "../src/config/env";
```
Assertions to include:
1. `loadConfig` accepts valid `REDIS_URL=rediss://cache.example:6379` and `TRUST_PROXY_HOPS=2`, rejects negative/non-integer `TRUST_PROXY_HOPS=-1` or invalid scheme `REDIS_URL=http://bad`.
2. `new RedisService({ ...config, redisUrl: undefined })` reports `status() === "disabled"`, returns `null` from `getJson`, does not throw on `setJson`.
3. `new RedisService` backed by a mock client whose methods reject (`new Error("ECONNRESET")`) degrades to `status() === "degraded"` and returns `null` (fail-open) instead of throwing.
4. `RateLimiterService` with working mock `RedisService.incrementWindow` enforces `maxRequests` across separate instances, and when `incrementWindow` returns `null` falls back to its local `Map` window cleanly.
5. Spin up an HTTP test app with `TRUST_PROXY_HOPS=2` and verify an endpoint (or Express handler using `extractClientIp`) resolves `198.51.100.77` from `X-Forwarded-For: 203.0.113.9, 198.51.100.77, 10.20.1.5` (rightmost 2 hops trusted), while `TRUST_PROXY_HOPS=0` ignores `X-Forwarded-For`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --import tsx --test backend/test/redis-rate-limit.test.ts` (from repo root, or `npm --prefix backend test -- test/redis-rate-limit.test.ts`)
Expected: FAIL (`Cannot find module '../src/core/cache/redis.service'`).

- [ ] **Step 3: Install `ioredis` and implement `env.ts`, `RedisService`, `RedisModule`, `RateLimiterService`, `PasswordResetService`, `app.factory.ts`, and `health.controller.ts`**

1. Run `npm --prefix backend install ioredis`.
2. In `backend/src/config/env.ts`, parse optional `REDIS_URL` (`redis:` / `rediss:` protocol validation), integer `TRUST_PROXY_HOPS` (`>= 0`, default `0`), and optional `INTERNAL_PROXY_SECRET`.
3. Create `backend/src/core/cache/redis.service.ts` (`@Injectable() implements OnModuleDestroy`): accept optional `Redis` client override or create `new Redis(config.redisUrl, { lazyConnect: true, maxRetriesPerRequest: 1, enableOfflineQueue: false })` only when `config.redisUrl` is present; attach `error` listener so unhandled socket errors never crash the Node process; implement Lua atomic `INCR` + `PEXPIRE` on first hit in `incrementWindow`.
4. Create `@Global() @Module({ providers: [RedisService], exports: [RedisService] }) export class RedisModule {}` and import in `AppModule`.
5. Update `RateLimiterService` (`@Optional() @Inject(RedisService)`) to `async checkLimit(...)` using `incrementWindow` first, falling back to existing `Map` logic if `null`. Update `await this.limiter.checkLimit(...)` in `PasswordResetService.requestReset`.
6. Update `app.factory.ts` (`app.set("trust proxy", config.trustProxyHops)` when `> 0`) and `HealthController.ready()` to return `{ status: "ok", redis: this.redis?.status() ?? "disabled" }`.

- [ ] **Step 4: Run tests and existing backend unit suite to verify pass**

Run: `npm --prefix backend run typecheck && npm --prefix backend test && node --import tsx --test backend/test/redis-rate-limit.test.ts`
Expected: PASS (`0` failures across all tests; `typecheck` exits `0`).

- [ ] **Step 5: Commit**

```bash
git add backend/package.json backend/package-lock.json backend/src/ backend/test/redis-rate-limit.test.ts
git commit -m "feat(backend): add optional ElastiCache Redis client, async rate limiter, and proxy trust config"
```

---

### Task 2: Redis Cache-Aside for Public Read Flows & Internal AI Rate-Limit Endpoint

**Files:**
- Create: `backend/src/features/catalog/catalog-cache.service.ts` (O(1) generation-versioned cache helper + invalidation helper shared cleanly)
- Modify: `backend/src/features/catalog/catalog.service.ts` (cache `taxonomies`)
- Modify: `backend/src/features/catalog/home.service.ts` (cache `get`)
- Modify: `backend/src/features/catalog/work-visibility.service.ts` (invalidate cache bump on commit)
- Modify: `backend/src/features/catalog/publication-status.service.ts` (invalidate cache bump on commit)
- Modify: `backend/src/features/catalog/work-deletion.service.ts` (invalidate cache bump on commit)
- Modify: `backend/src/features/chapters/chapter-publication.service.ts` & `publication-worker.ts` (invalidate cache bump after public publish/unpublish)
- Modify: `backend/src/features/catalog/catalog.module.ts` (register & export `CatalogCacheService`)
- Modify: `backend/src/features/rankings/rankings.service.ts` (cache first page when `!q.cursor && !q.snapshot` per `{board, period, mode, q, limit}` with `60s` TTL)
- Create: `backend/src/core/health/internal-rate-limit.controller.ts` (or in `AppModule`: `POST /internal/ai-rate-limit` protected by `X-Internal-Secret` timing-safe check against `config.internalProxySecret`, calling `RateLimiterService.checkLimit`)
- Test: `backend/test/cache-aside.test.ts`

**Interfaces:**
- Consumes: `RedisService`, `RateLimiterService`, `APP_CONFIG`
- Produces in `CatalogCacheService`:
  - `getCatalogVersion(): Promise<number>`
  - `bumpCatalogVersion(): Promise<void>`
  - `wrapHome<T>(keyParts: string, loader: () => Promise<T>): Promise<T>` (`60s` TTL)
  - `wrapTaxonomies<T>(keyParts: string, loader: () => Promise<T>): Promise<T>` (`300s` TTL)
- Endpoint for frontend proxy:
  - `POST /api/v1/internal/ai-rate-limit` (headers: `x-internal-secret`, `x-forwarded-for`; body: `{ bucket: "session" | "prompt" }`) -> returns `200 { allowed: true }` or `429 RATE_LIMIT_429` (`{ retryAfterSeconds }`).

- [ ] **Step 1: Write failing tests for O(1) versioned cache-aside (`safe` vs `all` isolation, invalidation, Redis outage fallback) and `POST /api/v1/internal/ai-rate-limit`**

Create `backend/test/cache-aside.test.ts`:
1. Verify `CatalogHomeService.get({ medium: "novel", contentMode: "safe" })` misses DB once, caches under `catalog:home:v1:novel:safe`, serves second call without touching `DiscoveryService.queryMany`, and stores `contentMode: "all"` under a separate key.
2. Verify calling `bumpCatalogVersion()` increments generation (`v1 -> v2`), causing the next `CatalogHomeService.get` call to miss and reload fresh data.
3. Verify `RankingsService.getBoard` caches default first-page calls (`!q.cursor && !q.snapshot`) for `60s` and bypasses cache when paginating with `q.cursor`.
4. Verify `POST /api/v1/internal/ai-rate-limit` rejects missing/wrong `X-Internal-Secret` with `403` and enforces per-IP limits (`30` prompts/min, `10` sessions/min) returning `429`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --import tsx --test backend/test/cache-aside.test.ts`
Expected: FAIL (`Cannot find module '../src/features/catalog/catalog-cache.service'`).

- [ ] **Step 3: Implement `CatalogCacheService`, cache hooks, invalidation triggers, and `InternalRateLimitController`**

1. Create `CatalogCacheService` injecting `@Optional() RedisService`: reads/bumps Redis integer key `catalog:version` (fallback `1` when Redis disabled/degraded) so invalidating works in O(1) across any number of ECS instances without `SCAN`.
2. Wrap `CatalogService.taxonomies` (`300s`), `CatalogHomeService.get` (`60s`), and `RankingsService.getBoard` (`60s` for first-page uncursored queries only, keying `rankings:v${ver}:${board}:${period}:${mode||'all'}:${q||''}:${limit}`).
3. Trigger `void this.cache?.bumpCatalogVersion()` after DB transaction commits in `WorkVisibilityService`, `PublicationStatusService`, `WorkDeletionService`, `ChapterPublicationService`, and `PublicationWorker`.
4. Add `InternalRateLimitController` mounted under `/internal/ai-rate-limit` in `AppModule`, reading client IP via `extractClientIp(req)` (`TRUST_PROXY_HOPS` honored) and requiring timing-safe match on `X-Internal-Secret` when `config.internalProxySecret` is configured (or loopback-only if unset in dev).

- [ ] **Step 4: Run typecheck and tests**

Run: `npm --prefix backend run typecheck && node --import tsx --test backend/test/cache-aside.test.ts && npm --prefix backend test`
Expected: PASS (`0` failures).

- [ ] **Step 5: Commit**

```bash
git add backend/src/ backend/test/cache-aside.test.ts
git commit -m "feat(backend): add Redis versioned cache-aside and internal AI rate-limit endpoint"
```

---

### Task 3: Backend Workers Supervisor (`workers:all`) and `seed-dev.ts --cloud-s3` Mode

**Files:**
- Create: `backend/scripts/workers-all.ts`
- Modify: `backend/package.json` (add `"workers:all": "tsx scripts/workers-all.ts"`, `"db:seed:cloud": "tsx scripts/seed-dev.ts --cloud-s3"`)
- Modify: `backend/scripts/seed-dev.ts:41-80,1050-1135,1385-1425,1934-2065` (add `--cloud-s3` flag gated by `ALLOW_CLOUD_SEED=true`, `S3_MEDIA_BUCKET`, `AWS_REGION`; upload compliant covers idempotently to `verified/{assetId}/{sha256}.{ext}` via `S3Client`; read `SEED_ADMIN_PASSWORD` / `SEED_DEMO_PASSWORD`)
- Modify: `backend/Dockerfile` (add a clean `seed` stage or keep `runner` lean while providing `Dockerfile` target `seed` that also copies `storage/public/assets` and `frontend/data` needed by `seed-dev.ts`)
- Test: `backend/test/seed-cloud-guard.test.ts`

**Interfaces:**
- Produces CLI `npm --prefix backend run workers:all`: spawns continuous loops (`media:worker`, `chapters:publication-worker`, `chapters:import-worker`, `auth:reset-worker`) + scheduled intervals every `15 min` (`library:rating-worker`) and `1 hour` (`reading:maintenance -- --once`, `rankings:maintenance -- --once`), restarts any crashed child after `5s` backoff, propagates `SIGINT`/`SIGTERM` cleanly.
- Produces helper in `seed-dev.ts`:
  - `assertCloudSeedConfig(databaseUrl: string | undefined, env: NodeJS.ProcessEnv): CloudSeedConfig`
  - `verifiedS3Key(assetId: string, checksum: string, mime: string): string` -> `verified/${assetId}/${checksum}.${ext}`
  - `uploadVerifiedCoverToS3(client, bucket, key, diskPath, mime)` (`PutObjectCommand` with `IfNoneMatch: "*"`, ignoring `PreconditionFailed` `412` when unchanged object already exists).

- [ ] **Step 1: Write failing tests for `--cloud-s3` guardrails and `verifiedS3Key` formatting**

Create `backend/test/seed-cloud-guard.test.ts`:
1. Default `assertSafeDatabaseUrl("postgresql://u:p@rds.amazonaws.com:5432/novelverse")` continues to throw.
2. `assertCloudSeedConfig` throws if `ALLOW_CLOUD_SEED !== "true"`, or if `S3_MEDIA_BUCKET` / `AWS_REGION` / `SEED_ADMIN_PASSWORD` is missing (or password length `< 8`), and accepts valid RDS PostgreSQL URL when all flags are set.
3. `verifiedS3Key(assetId, checksum, "image/jpeg")` returns `verified/${assetId}/${checksum}.jpg` (never starting with `local:assets/`).
4. Mock `S3Client` test confirms `uploadVerifiedCoverToS3` sends `PutObjectCommand` with `Bucket`, `Key`, `ContentType`, `IfNoneMatch: "*"`, and succeeds idempotently on `PreconditionFailed`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --import tsx --test backend/test/seed-cloud-guard.test.ts`
Expected: FAIL (`assertCloudSeedConfig is not a function`).

- [ ] **Step 3: Implement `seed-dev.ts --cloud-s3`, `workers-all.ts`, and `backend/Dockerfile` `seed` target**

1. Update `backend/scripts/seed-dev.ts` (`assertCloudSeedConfig`, `verifiedS3Key`, `uploadVerifiedCoverToS3`): when `--cloud-s3` is passed, upload compliant cover files (derived via `sharp` into `/tmp/dev-covers` when `options.devCoversDir` points to `/tmp`) to S3 under `verified/${assetId}/${checksum}.${ext}`, set both `sourceKey` (or `cloud-seed:${relToAssets}` distinct from `local:assets/`) and `verifiedObjectKey` to `verified/${assetId}/${checksum}.${ext}` with `sourceVersionId: "cloud-seed"`, and update `ensureDevAdminUser` + author accounts to hash `SEED_ADMIN_PASSWORD` / `SEED_DEMO_PASSWORD` when present.
2. Create `backend/scripts/workers-all.ts` and register `"workers:all"` + `"db:seed:cloud"` in `backend/package.json`.
3. Add `FROM runner AS seed` target at the end of `backend/Dockerfile` copying `storage/public/assets` to `/app/storage/public/assets` and `frontend/data` to `/app/frontend/data` (`WORKDIR /app/backend`), leaving the default final stage cleanly either `runner` (add `target: runner` explicitly in `compose.yaml` as it already has!).

- [ ] **Step 4: Run tests and verify TypeScript + local seed `--dry-run`**

Run: `npm --prefix backend run typecheck && node --import tsx --test backend/test/seed-cloud-guard.test.ts && npm --prefix backend test`
Expected: PASS (`0` failures).

- [ ] **Step 5: Commit**

```bash
git add backend/package.json backend/Dockerfile backend/scripts/ backend/test/seed-cloud-guard.test.ts
git commit -m "feat(backend): add multi-worker supervisor and --cloud-s3 seed mode for RDS and S3"
```

---

### Task 4: Frontend `/opencode/*` Streaming Proxy, Active Model Resolution, and `/admin/config` Cloud Support

**Files:**
- Modify: `frontend/package.json` (add `"@aws-sdk/client-ssm": "^3.750.0"`, keep Next 16 / React 19 untouched)
- Create: `frontend/lib/opencode-proxy.ts` (testable pure/DI helpers: route allowlist, path-traversal validator, SSM/env token loader with cache & 401 refresh, Admin JWT check helper, rate-limit forwarding)
- Create: `frontend/app/opencode/[...path]/route.ts` (Edge-free Node.js runtime App Router handler streaming SSE & JSON)
- Create: `frontend/app/opencode/active-model/route.ts` (`GET` public + `PUT` verified Admin only, persisting active `{ providerID, id, variant }` in SSM `/novelverse/opencode/active-model` or in-memory fallback locally)
- Modify: `frontend/next.config.ts:17-23` (ensure `/opencode/:path*` is handled by Next App Router routes, keeping `/api/v1/:path*` rewrite)
- Modify: `frontend/lib/opencode-client.ts:1-27,94-105` (support prefix base paths like `/opencode`, preserve `translationModel` fallback export, add `fetchActiveModel` / `resolvePreferredModel`)
- Modify: `frontend/lib/opencode-settings.ts` (resolve `/opencode` via `NEXT_PUBLIC_OPENCODE_URL` onto `window.location.origin` cleanly when relative)
- Modify: `frontend/lib/opencode-translation.ts` & `frontend/lib/story-advisor.ts` (normalize empty variant `variant || ''` cleanly in `matchesModel` and accept dynamically resolved `model`)
- Modify: `frontend/components/public/use-reader-translation.ts` & `frontend/components/public/use-story-advisor.ts` (resolve active model dynamically via `/opencode/active-model` + `/opencode/api/model` if saved model is unavailable or `gpt-6-luna` missing)
- Modify: `frontend/components/admin/config-view.tsx` & `frontend/components/admin/provider-connection.tsx` (in non-loopback Cloud mode, keep Cloud URL `/opencode`, test connection, load real enabled models, save selection via `PUT /opencode/active-model` using Admin session Bearer token, disable local `127.0.0.1:43127` button & pass Admin Bearer token cleanly only if authorized)
- Test: `frontend/tests/opencode-cloud-proxy.test.ts`

**Interfaces:**
- Produces in `frontend/lib/opencode-proxy.ts`:
  - `isAllowedPublicOpenCodePath(method: string, pathSegments: string[]): boolean` (`false` for `..`, `/api/integration/*`, `/auth/connect/*`)
  - `isAdminIntegrationPath(pathSegments: string[]): boolean`
  - `verifyAdminBearer(authHeader: string | null, apiInternalBase: string): Promise<boolean>`
  - `checkPublicAiRateLimit(bucket: "session" | "prompt", headers: Headers, apiInternalBase: string, secret?: string): Promise<{ allowed: boolean; retryAfterSeconds?: number }>`
- Produces in `frontend/lib/opencode-client.ts`:
  - `resolveOpenCodeEndpoint(baseUrl: string, apiPath: string): string`
  - `resolveDynamicModel(connection: Connection, preferred?: { providerID: string; id: string; variant?: string }): Promise<{ providerID: string; id: string; variant: string }>`

- [ ] **Step 1: Write failing unit tests for OpenCode proxy guardrails, URL path resolution, and flexible model fallback**

Create `frontend/tests/opencode-cloud-proxy.test.ts`:
1. `isAllowedPublicOpenCodePath` allows `GET /api/info`, `GET /api/model`, `GET /api/event`, `POST /api/session`, `POST /api/session/s1/prompt`, `GET /api/session/s1/message`, `POST /api/session/s1/interrupt`, `DELETE /api/session/s1`; rejects `POST /api/integration/openai/connect/key`, `GET /api/integration`, `GET /auth/connect/abc`, and any path containing `..` or `%2e%2e`.
2. `resolveOpenCodeEndpoint("/opencode", "/api/session")` on client (given `origin = "https://d123.cloudfront.net"`) returns `"https://d123.cloudfront.net/opencode/api/session"`, and `resolveOpenCodeEndpoint("http://127.0.0.1:4096", "/api/event")` still returns `"http://127.0.0.1:4096/api/event"`.
3. `resolveDynamicModel` picks server active model if enabled in `/api/model`, else picks configured env model if enabled, else falls back to the first enabled model in OpenCode `/api/model` (e.g., `gpt-4o-mini` / `variant: ""`) instead of crashing when `gpt-6-luna` is absent.
4. `checkPublicAiRateLimit` returns `{ allowed: false, retryAfterSeconds: 60 }` when backend internal endpoint responds `429`.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test frontend/tests/opencode-cloud-proxy.test.ts` (keep relative imports in `opencode-cloud-proxy.test.ts` so Node v24 strips types cleanly without requiring `tsx` inside `frontend/`)
Expected: FAIL (`Cannot find module '../lib/opencode-proxy'`).

- [ ] **Step 3: Implement `opencode-proxy.ts`, Next App Router proxy handlers, URL/model resolution, and `/admin/config` updates**

1. Run `npm --prefix frontend install @aws-sdk/client-ssm`.
2. Create `frontend/lib/opencode-proxy.ts` + `frontend/app/opencode/[...path]/route.ts` (`export const dynamic = "force-dynamic"; export const runtime = "nodejs";`):
   - Validate path allowlist (`isAllowedPublicOpenCodePath`, or verify `verifyAdminBearer` if `isAdminIntegrationPath`).
   - Enforce `checkPublicAiRateLimit` on `POST /api/session` (`"session"`) and `POST /api/session/*/prompt` (`"prompt"`).
   - Fetch token from `process.env.OPENCODE_SERVER_TOKEN` or cached SSM parameter (`process.env.OPENCODE_TOKEN_SSM_PARAM`); if upstream OpenCode responds `401`, force-refresh token from SSM once and retry!
   - Stream response body directly (`return new Response(upstream.body, { status: upstream.status, headers })`, preserving `text/event-stream` with `Cache-Control: no-store`).
3. Create `frontend/app/opencode/active-model/route.ts` (`GET` public, `PUT` Admin Bearer verified, saving JSON `{ providerID, id, variant }` to SSM `OPENCODE_ACTIVE_MODEL_SSM_PARAM` when set, plus short in-memory cache).
4. Update `opencode-client.ts`, `opencode-settings.ts`, `use-reader-translation.ts`, `use-story-advisor.ts`, `config-view.tsx` cleanly while preserving existing `translationModel` exports and `127.0.0.1:4096` local mode when hostname is loopback.

- [ ] **Step 4: Run frontend typecheck, unit tests, and build check**

Run: `node --test frontend/tests/opencode-cloud-proxy.test.ts && npm --prefix frontend run typecheck && node --test frontend/scripts/check-opencode-container.test.mjs && node --test frontend/scripts/opencode-pair-helper.test.mjs`
Expected: PASS (`0` failures; `typecheck` exits `0`).

- [ ] **Step 5: Commit**

```bash
git add frontend/package.json frontend/package-lock.json frontend/app/opencode/ frontend/lib/ frontend/components/ frontend/tests/opencode-cloud-proxy.test.ts
git commit -m "feat(frontend): add Next /opencode streaming proxy and flexible model resolution"
```

---

### Task 5: OpenCode Cloud Entrypoint & ECS SSM Token Sync Container

**Files:**
- Create: `infra/opencode/docker-entrypoint-cloud.sh` (POSIX `/bin/sh` script for ECS `OpenCodeService`)
- Modify: `infra/opencode/Dockerfile:1-12` (COPY `docker-entrypoint-cloud.sh` into `/usr/local/bin/docker-entrypoint-cloud.sh` with executable bit, keeping `USER 10001:10001`, `opencode.jsonc`, and default entrypoint/CMD 100% compatible with local `check-opencode-container.test.mjs`)
- Create: `infra/opencode/ssm-sync/sync-token.mjs` + `infra/opencode/ssm-sync/Dockerfile` (tiny Node 22 Alpine sidecar watching shared EBS `/home/opencode/.local/share/opencode/server-token.txt` and pushing updates to SSM `/novelverse/opencode/token` with `@aws-sdk/client-ssm`)
- Test: Docker smoke check against local `opencode:2.2.6` + script syntax test (`node --check infra/opencode/ssm-sync/sync-token.mjs`)

**Interfaces:**
- `docker-entrypoint-cloud.sh`: starts `opencode serve --service --hostname 0.0.0.0 --port 4096`, waits for loopback `:4096`, verifies cached `/home/opencode/.local/share/opencode/server-token.txt` against `GET /api/info` (or runs `opencode pair --url http://127.0.0.1:4096` + `wget` redeem to save token chmod `600`), checks `/api/integration` and if `OPENAI_API_KEY` env var is set & provider `AI_PROVIDER_ID` (default `openai`) has zero connections calls `POST /api/integration/${AI_PROVIDER_ID}/connect/key`, then keeps foreground wait on `opencode serve` PID trapping `SIGTERM`/`SIGINT`.
- `sync-token.mjs`: reads `TOKEN_FILE_PATH` & `OPENCODE_TOKEN_SSM_PARAM`; when file changes, calls `PutParameterCommand({ Name, Value, Type: "SecureString", Overwrite: true })`.

- [ ] **Step 1: Write `docker-entrypoint-cloud.sh` and `ssm-sync/sync-token.mjs` + `ssm-sync/Dockerfile`**

Ensure `docker-entrypoint-cloud.sh` uses `LF` line endings (enforce `sed -i 's/\r$//'` in `infra/opencode/Dockerfile`), never logs `OPENAI_API_KEY` or raw token values to CloudWatch stdout, and forwards `SIGTERM` cleanly.

- [ ] **Step 2: Build updated `infra/opencode/Dockerfile` image locally and verify existing container security tests still pass**

Run: `npm --prefix frontend run ai:setup && npm --prefix frontend run ai:up -- --wait && npm --prefix frontend run ai:check && npm --prefix frontend run ai:down`
Expected: `check-opencode-container.mjs` outputs `ALL CHECKS PASSED`.

- [ ] **Step 3: Smoke-test `docker-entrypoint-cloud.sh` inside throwaway Docker container (`--read-only --tmpfs /tmp`)**

Run: throwaway `docker run --rm --entrypoint /usr/local/bin/docker-entrypoint-cloud.sh ...` mounting a scratch docker volume to `/home/opencode`, confirming `server-token.txt` is written and `GET /api/model` responds `200` with Basic auth using that token, then clean up scratch volume.
Expected: HTTP `200` model catalog JSON returned without exiting early.

- [ ] **Step 4: Commit**

```bash
git add infra/opencode/Dockerfile infra/opencode/docker-entrypoint-cloud.sh infra/opencode/ssm-sync/
git commit -m "feat(infra): add OpenCode Cloud bootstrap entrypoint and SSM token sync sidecar"
```

---

### Task 6: CloudFormation 4-Stack IaC & Linux `x86_64` Lambda Builder

**Files:**
- Create: `infra/aws/01-network.yaml`
- Create: `infra/aws/02-data.yaml`
- Create: `infra/aws/03-media.yaml`
- Create: `infra/aws/04-compute-edge.yaml`
- Create: `infra/aws/scripts/package-lambda.mjs` (builds `backend/lambdas/image-verifier` inside `node:22-bookworm-slim` Linux x64 container so `sharp` uses Linux x64 binaries, outputs `dist/image-verifier.zip`)
- Create: `infra/aws/scripts/validate-templates.mjs` (validates all 4 YAML templates via `yaml` with custom CloudFormation short-tags `!Ref`, `!GetAtt`, `!Sub`, `!Join`, `!If`, `!Equals`, `!Select`, `!Split`, `!Base64`, asserts required Parameters, Outputs, Private Subnet isolation rules, S3 Block Public Access, Origin Header rule on ALB, CloudFront OAC + KeyGroup, Budgets, CloudTrail)
- Test: `infra/aws/scripts/validate-templates.test.mjs`

**Interfaces (Cross-Stack Exports / Parameter Wiring):**
- `01-network.yaml` exports/outputs: `VpcId`, `PublicSubnetA`, `PublicSubnetB`, `PrivateAppSubnetA`, `PrivateAppSubnetB`, `PrivateDataSubnetA`, `PrivateDataSubnetB`, `AlbSGId`, `AppFargateSGId`, `WorkerEc2SGId`, `DataSGId`. (ALB ingress uses CloudFront origin-facing Managed Prefix List data lookup or dynamic lookup; AppSG accepts `3001`/`4000` from `AlbSG` and `4000` self; WorkerEc2SG accepts `4096` from `AppFargateSG`; DataSG accepts `5432`/`6379` from `AppFargateSG` & `WorkerEc2SG`.)
- `02-data.yaml` consumes Network Stack outputs (`PrivateDataSubnetA/B`, `DataSGId`); exports/outputs: `RdsEndpoint`, `RdsPort`, `DbSecretArn` (or injected password secret + connection string), `RedisEndpoint`, `RedisPort`.
- `03-media.yaml` consumes `OpsAlertEmail`, `CloudFrontOrigin` (optional initially -> updated once Stack 4 prints domain or allowed wildcard/explicit CloudFront domain parameter, plus `VerifierCodeBucket`, `VerifierCodeKey`); exports/outputs: `MediaBucketName`, `MediaBucketRegionalDomainName`, `VerifyQueueUrl`, `ResultQueueUrl`, `OpsAlertTopicArn`, `UploadPolicyArn`, `WorkerMediaPolicyArn`, `SesSendPolicyArn`.
- `04-compute-edge.yaml` consumes Network/Data/Media outputs + `OriginVerifySecret` + `CloudFrontPublicKeyPem` + Secrets Manager secrets + ECR image URIs (`FrontendImage`, `BackendImage`, `OpenCodeImage`, `SsmSyncImage`); provisions: ECR repos (or stack 0 / stack 3.5 so ECR exists BEFORE pushing images! **IMPORTANT: put ECR repos in a tiny `00-registry.yaml` OR create ECR repos as step 1 before pushing images**, then Stack 4 launches ECS Fargate + EC2 ASG EBS + ALB + CloudFront + CloudWatch + Budgets + CloudTrail!).
  - *Crucial Catch*: ECS services in Stack 4 cannot stabilize unless Docker images already exist in ECR! Creating `infra/aws/00-registry.yaml` (3 ECR repos + Lambda artifact S3 bucket) OR passing ECR creation before Stack 4 guarantees `04-compute-edge.yaml` never deadlocks on missing images!

- [ ] **Step 1: Write template structural validator test first (`infra/aws/scripts/validate-templates.mjs` + `validate-templates.test.mjs`)**

Assert: all templates (`00-registry.yaml`, `01-network.yaml`, `02-data.yaml`, `03-media.yaml`, `04-compute-edge.yaml`) parse cleanly with CloudFormation intrinsic tags, `DataSG` has zero `0.0.0.0/0` ingress rules, `MediaBucket` enforces `BlockPublicAcls: true` & HTTPS-only bucket policy, ALB has default `403` action and `X-Origin-Verify` header rule, CloudFront configures `/verified/*` TrustedKeyGroup + OAC and `/api/*` `CachingDisabled`, and EC2 ASG LaunchTemplate specifies encrypted `gp3` `30 GB` EBS volume.

- [ ] **Step 2: Run validator test to verify it fails cleanly before templates exist**

Run: `node --test infra/aws/scripts/validate-templates.test.mjs`
Expected: FAIL (`ENOENT`).

- [ ] **Step 3: Author `00-registry.yaml`, `01-network.yaml`, `02-data.yaml`, `03-media.yaml`, `04-compute-edge.yaml`, and `package-lambda.mjs`**

Ensure:
- `01-network.yaml` uses AWS Systems Manager Parameter Store or EC2/Lambda-free lookup or parameter `CloudFrontPrefixListId` (`pl-31a34658` for `ap-southeast-1` / dynamically fetched by `deploy.mjs` via `aws ec2 describe-managed-prefix-lists --filters Name=prefix-list-name,Values=com.amazonaws.global.cloudfront.origin-facing` so the template stays 100% portable across regions!).
- `04-compute-edge.yaml` includes:
  - ECS Cluster (`ContainerInsights: enabled`) with Capacity Providers `[FARGATE, Ec2CapacityProvider]`
  - `FrontendService` (`Fargate`, desired 1..2, `ApplicationAutoScaling` Target Tracking CPU 60%)
  - `BackendService` (`Fargate`, desired 1..2, `ApplicationAutoScaling` Target Tracking CPU 60%, `/health/ready` check)
  - EC2 ASG + LaunchTemplate (`Encrypted: true, VolumeType: gp3, VolumeSize: 30`, `SSMManagedInstanceCore` + host directory `/home/opencode` on EBS + `WorkerService` running `npm run workers:all` + `OpenCodeService` task with `opencode` + `ssm-sync` containers)
  - Public ALB + TargetGroups + Header-verified Listener Rules (`/api/v1/*`, `/health/*` -> `BackendTG`, `/*` -> `FrontendTG`, default fallback -> `403` fixed response)
  - CloudFront Distribution + OAC + PublicKey/KeyGroup + S3 Origin (`/verified/*` with `Realtime`/`CachingDisabled` + `TrustedKeyGroups`) + ALB Origin (`/api/*`, `/opencode/*` `CachingDisabled` + `AllViewerExceptHostHeader` + all 7 methods; `/_next/static/*` `CachingOptimized`)
  - CloudWatch Dashboard + Alarms -> `OpsAlertTopic`, CloudTrail (`ManagementEvents: true`), AWS Budgets (`$10`, `$20`, `$30`).

- [ ] **Step 4: Validate all templates and test Linux `x86_64` Lambda zip build**

Run: `node --test infra/aws/scripts/validate-templates.test.mjs && node infra/aws/scripts/package-lambda.mjs --dry-run` (plus real Docker packaging run checking `@img/sharp-linux-x64` exists inside zip!).
Expected: Template validation PASSES, Lambda zip contains `index.js` + `node_modules/@img/sharp-linux-x64`.

- [ ] **Step 5: Commit**

```bash
git add infra/aws/ backend/package.json
git commit -m "feat(infra): add 5-stack CloudFormation templates and Linux x64 Lambda packager"
```

---

### Task 7: Deployment, Cloud Migration/Seed, Cost Control & Teardown Scripts

**Files:**
- Create: `infra/aws/scripts/deploy-lib.mjs` (pure testable helpers: CloudFormation param formatting, random secret/RSA signing key generation via `node:crypto`, stack polling, CloudFront URL extraction)
- Create: `infra/aws/scripts/deploy.mjs` (orchestrates AWS CLI checks, `00-registry`, Lambda Linux zip build/upload, Docker build & ECR push on `linux/amd64`, CloudFormation stacks `01->02->03->04`, SES email verification check, ECS one-off `db:migrate` + `db:seed:taxonomy` + `seed-dev.ts --cloud-s3`, updates S3 CORS to final `https://<dist>.cloudfront.net` + ECS env `WEB_ORIGIN`/`APP_URL`)
- Create: `infra/aws/scripts/cost-control.mjs` (`--action pause | resume | teardown`: sets ECS desired=0, EC2 ASG min/desired=0, stops RDS vs starts RDS + scales back up vs ordered teardown `04 -> 03 -> 02 -> 01 -> 00`)
- Create: `infra/aws/scripts/smoke-test-cloud.mjs` (runs live automated HTTP/HTTPS probes against deployed `https://<dist>.cloudfront.net`: `/health/ready`, `/api/v1/home`, cookie `Secure` + `HttpOnly` check on login, signed cover image `200`, S3 direct `403`, ALB direct bypass `403`, `/opencode/api/model` `200`, `/opencode/api/integration` `403`, Redis cache latency comparison)
- Test: `infra/aws/scripts/deploy-lib.test.mjs`

**Interfaces:**
- Produces CLI `node infra/aws/scripts/deploy.mjs --region ap-southeast-1 --prefix novelverse --ops-email <email>`
- Produces CLI `node infra/aws/scripts/cost-control.mjs --action pause|resume|teardown`
- Produces CLI `node infra/aws/scripts/smoke-test-cloud.mjs --url https://<dist>.cloudfront.net --alb-url http://<alb-dns> --bucket <media-bucket>`

- [ ] **Step 1: Write failing unit tests for `deploy-lib.mjs` (`generateCloudFrontKeyPairPem`, `buildStackParameters`, `parseStackOutputs`)**

Assert generated RSA-2048 keys match PKCS#8 / SPKI format required by CloudFront PublicKey + `@aws-sdk/cloudfront-signer`, secret generator produces valid 64-char hex for `RESET_TOKEN_OUTBOX_KEY`, and stack parameter serializer redacts secrets in console output.

- [ ] **Step 2: Run test to verify failure**

Run: `node --test infra/aws/scripts/deploy-lib.test.mjs`
Expected: FAIL (`Cannot find module './deploy-lib.mjs'`).

- [ ] **Step 3: Implement `deploy-lib.mjs`, `deploy.mjs`, `cost-control.mjs`, and `smoke-test-cloud.mjs`**

Ensure `aws cloudformation validate-template` runs against all templates at the start of `deploy.mjs`, Docker images are built with `--platform linux/amd64` (important when running Docker Desktop!), `frontend` image receives `--build-arg NEXT_PUBLIC_OPENCODE_URL=/opencode`, and CloudFront domain update cleanly syncs `WEB_ORIGIN`, `APP_URL`, `CLOUDFRONT_MEDIA_DOMAIN`, and S3 CORS without manual console guesswork.

- [ ] **Step 4: Run unit tests + syntax checks**

Run: `node --test infra/aws/scripts/deploy-lib.test.mjs && node --check infra/aws/scripts/deploy.mjs && node --check infra/aws/scripts/cost-control.mjs && node --check infra/aws/scripts/smoke-test-cloud.mjs`
Expected: PASS (`0` failures).

- [ ] **Step 5: Commit**

```bash
git add infra/aws/scripts/
git commit -m "feat(infra): add AWS CloudFormation deploy, cost-control, and live smoke-test scripts"
```

---

### Task 8: Live AWS Deployment, Evidence Collection, Diagram Alignment, and Final `.docx` Rewrite

**Files:**
- Modify: `docs/report/diagrams/arch-high-level.puml` -> regenerate `docs/report/diagrams/arch-high-level.png`
- Modify: `docs/report/architecture.md` (align final overview with live Option 2 CloudFront/ALB/Fargate/EC2-ASG-EBS/RDS/ElastiCache/S3-Lambda-SES architecture)
- Create: `docs/report/evidence/` (store real captured metrics logs, smoke test JSON output, console screenshots from live run)
- Modify: `Báo cáo bài tập lớn cuối kỳ Điện toán đám mây.docx` (restructure via Python `python-docx` script cleanly into 4 chapters matching the assignment prompt: `1. Yêu cầu KH & Kế hoạch đề xuất Cloud`, `2. Thiết kế giải pháp AWS`, `3. Triển khai & Kiểm thử thực tế`, `4. Vận hành, Bàn giao & Chuyển giao công nghệ`, with real captured numbers & screenshots and zero AI tells per `/humanizer`)

- [ ] **Step 1: Verify local AWS CLI installation and credentials (`aws sts get-caller-identity`), then execute `deploy.mjs`**

Guide/install AWS CLI v2 if not yet on machine, confirm SES sender verification email click, run `node infra/aws/scripts/deploy.mjs`, then verify ECS services healthy and RDS seeded.

- [ ] **Step 2: Execute full live test suite & collect real evidence (`docs/report/evidence/`)**

1. Run `smoke-test-cloud.mjs` (records `/health/ready`, login `Set-Cookie`, signed S3 image, S3/ALB bypass `403`, `/opencode/api/model`, integration `403`, RDS vs ElastiCache Redis latency comparison).
2. Browser E2E verification on `https://<dist>.cloudfront.net`: create novel + upload JPG cover -> wait Lambda -> verify CloudFront image renders; test dynamic AI model switch + chapter translation + Story Advisor; trigger Forgot Password -> confirm real SES email arrival.
3. Load test (`/api/v1/home` / catalog) to observe Fargate CPU target-tracking scale-out & EC2 ASG CloudWatch graphs; enable `EnableMultiAz=true` on `02-data.yaml`, perform RDS Reboot With Failover, record recovery latency; test invalid-image rejection -> SQS DLQ -> CloudWatch SNS alert email.
4. Capture real AWS Console screenshots (VPC/SG, ECS Fargate + EC2 ASG/EBS, RDS Multi-AZ, ElastiCache, S3/Lambda/SQS, CloudFront, CloudWatch Dashboard, Trusted Advisor, CloudTrail, Budgets, Pricing Calculator estimate) into `docs/report/evidence/`.

- [ ] **Step 3: Regenerate `docs/report/diagrams/arch-high-level.puml` -> `.png` and update `docs/report/architecture.md`**

Render via Kroki (reusing existing `render_arch_puml.py` pattern, pure `#FFFFFF` background, minimal labels matching Option 2 topology).

- [ ] **Step 4: Rewrite `Báo cáo bài tập lớn cuối kỳ Điện toán đám mây.docx` in 4 Chapters**

Use a dedicated `python-docx` builder script incorporating Chapters 1 to 4 + real AWS evidence screenshots + AWS Pricing Calculator TCO table + 25-entity data summary + `/humanizer` automated hygiene check (`EM_DASH=0`, `EN_DASH=0`, `CURLY_Q=0`, no bold-colon filler), and pause/clean up running AWS compute resources via `cost-control.mjs --action pause` until final demo day (`02/12` `13h30`).

---

## Self-Review Checklist

1. **Spec coverage:** Section 4 stacks -> Task 6 (`00-registry` + `01..04`); Section 5.1 Redis/RateLimiter -> Task 1 & Task 2; Section 5.2 `TRUST_PROXY_HOPS` & `/health/ready` -> Task 1; Section 5.3 `/opencode/*` streaming proxy, allowlist/rate-limit, dynamic models, EC2 entrypoint -> Task 4 & Task 5; Section 5.4 `workers:all` & `seed-dev.ts --cloud-s3` -> Task 3; Section 6 deploy/cost/test -> Task 7 & Task 8; Section 7 diagram alignment & `.docx` rewrite -> Task 8. Zero spec gaps.
2. **Step concreteness:** Every step names exact files, exports/signatures, assertions, and verification commands (`node --import tsx --test ...`, `npm --prefix backend run typecheck`, `npm --prefix frontend run typecheck`, `node --test ...`). No `"TBD"` or ungrounded flags.
3. **Type & signature consistency:** `RedisService.status()`, `checkLimit` async, `CatalogCacheService.bumpCatalogVersion()`, `verifyAdminBearer`, `isAllowedPublicOpenCodePath`, `assertCloudSeedConfig`, `verifiedS3Key`, `deploy-lib.mjs` match across all tasks.
4. **Review Focus pinned:** All 5 failure modes (`Redis outage fail-open`, `/opencode` mutation & burst protection, non-`gpt-6-luna` dynamic resolution, `--cloud-s3` safety guards & `verified/` S3 keys, multi-hop `trust proxy`) have explicit tests in Tasks 1 to 4.
