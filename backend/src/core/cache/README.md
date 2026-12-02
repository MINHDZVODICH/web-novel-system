# Cache (`src/core/cache`)

Global fail-open Redis integration module built on `ioredis`. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `redis.module.ts` | `RedisModule` | Global `@Module` providing and exporting `RedisService`. |
| `redis.service.ts` | `RedisService`, `REDIS_CLIENT`, `RedisStatus`, `RedisClientLike` | Manages an optional `ioredis` client from `AppConfig.redisUrl` (or injected `REDIS_CLIENT` for tests), reports `"disabled" \| "connected" \| "degraded"` status, and exposes fail-open helpers (`getJson`, `setJson`, `getNumber`, `bumpCounter`, and Lua-scripted atomic `incrementWindow`). |
