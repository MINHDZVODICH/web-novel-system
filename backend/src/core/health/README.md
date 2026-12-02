# Health & Internal Endpoints (`src/core/health`)

Liveness/readiness probe routes and internal proxy rate-limit enforcement. Also contains `.gitkeep`.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `health.controller.ts` | `HealthController`: `GET /health/live`, `GET /health/ready` | Mounted without `/api/v1` prefix and excluded from `EnvelopeInterceptor`. `live` returns `{ status: "ok" }`; `ready` runs `DatabaseService.ping()` and reports `{ status: "ok", redis: "disabled" \| "connected" \| "degraded" }` (returning `503` `{ status: "unavailable" }` on DB failure). |
| `internal-rate-limit.controller.ts` | `InternalRateLimitController`: `POST /api/v1/internal/ai-rate-limit` | Enforces `INTERNAL_PROXY_SECRET` (`x-internal-secret` timing-safe check, or loopback-only in non-production when unset) and checks `session` (10 req/min) or `prompt` (30 req/min) rate limits via `RateLimiterService`. |
