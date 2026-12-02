# Core Infrastructure (`src/core`)

Platform infrastructure modules, ports, adapters, and operational controllers shared across feature modules.

## Subdirectories

| Directory | Purpose |
| --- | --- |
| [`cache/`](./cache/README.md) | Fail-open Redis client module (`RedisModule`, `RedisService`). |
| [`database/`](./database/README.md) | PostgreSQL Prisma client wrapper and transaction helper (`DatabaseModule`, `DatabaseService`, `DbTx`). |
| [`health/`](./health/README.md) | Unwrapped liveness/readiness probes (`HealthController`) and internal proxy rate-limit endpoint (`InternalRateLimitController`). |
| [`identity/`](./identity/README.md) | Password credential abstraction (`CredentialProvider`) and scrypt PostgreSQL implementation (`PostgresCredentialProvider`). |
| [`mail/`](./mail/README.md) | Email port, templates, and both AWS SES (`SesMailAdapter`) and SMTP (`SmtpMailAdapter`) transport adapters. |
| [`media/`](./media/README.md) | `sharp`-based image validation and re-encoding (`verifyImage`, `verifyCover`, `verifyPage`). |
| [`rate-limiter/`](./rate-limiter/README.md) | Sliding-window / fixed-window rate limiter backed by Redis with local in-memory fallback (`RateLimiterService`). |
| [`storage/`](./storage/README.md) | Media and archive object storage contracts, S3 adapters, CloudFront URL signing, and non-production local asset bridge. |

## Placeholder Subdirectories

The following directories currently contain only `.gitkeep` as reserved extension points:
- `analytics/`
- `logger/`
- `messaging/`
