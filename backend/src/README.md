# Backend Application Source (`src`)

NestJS 11 modular monolith source tree for NovelVerse.

## Entrypoints & Root Modules

| File | Key Symbols | Responsibility |
| --- | --- | --- |
| `main.ts` | `main` | Boots the Nest application via `createApp()`, reads `APP_CONFIG`, and binds `config.port` (`127.0.0.1` when `localDemoPassword` is set, otherwise `0.0.0.0` unless overridden by `HOST`). |
| `app.factory.ts` | `configureApp`, `createApp` | Configures Express `trust proxy`, global `/api/v1` route prefix (excluding `GET /health/live` and `GET /health/ready`), `X-Request-ID` & `Cache-Control: no-store` middleware, 512 KB JSON body limit, global `ApiExceptionFilter`, global `EnvelopeInterceptor`, and graceful shutdown hooks. |
| `app.module.ts` | `AppModule` | Root `@Module` exposing `AppModule.register(overrides)` importing `ConfigModule`, `DatabaseModule`, `RedisModule`, and all 13 feature modules (`PoliciesModule`, `UsersModule`, `AuthModule`, `MediaModule`, `CatalogModule`, `ChaptersModule`, `LibraryModule`, `ReadingModule`, `RankingsModule`, `CommunityModule`, `ListsModule`, `NotificationsModule`, `SupportModule`), plus `HealthController` and `InternalRateLimitController`. |

## Directory Structure

| Directory | Purpose |
| --- | --- |
| [`config/`](./config/README.md) | Environment parsing (`AppConfig`, `loadConfig`), reading rate-policy defaults, and global Nest DI bindings (`ConfigModule`). |
| [`core/`](./core/README.md) | Infrastructure adapters and platform services (PostgreSQL/Prisma, Redis, health & internal rate-limit endpoints, password credentials, SES/SMTP mail, image verification, rate limiter, S3/CloudFront/local storage). |
| [`features/`](./features/README.md) | 13 business-domain feature modules, controllers, services, repositories, and background workers. |
| [`shared/`](./shared/README.md) | Cross-module contracts/ports, OpenAPI-generated types, HTTP guards, exception filter, response envelope interceptor, domain policies, IP extraction, and UUID validation. |
| `composition/` | Reserved placeholder directory (currently contains only `.gitkeep`). |
