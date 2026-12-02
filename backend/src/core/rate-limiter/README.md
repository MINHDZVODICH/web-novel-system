# Rate Limiter (`src/core/rate-limiter`)

Application-level request throttling service with Redis atomic window support and automatic in-memory fallback.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `rate-limiter.service.ts` | `RateLimiterService`, `RateLimitCheckResult` | Exposes `checkLimit(key, maxRequests, windowMs)` and `reset(key?)`. Uses `RedisService.incrementWindow("ratelimit:" + key, windowMs)` when Redis is available and falls back cleanly to a local sliding-window `Map` with opportunistic cleanup (`> 10,000` keys) when Redis is disabled or fails. |
