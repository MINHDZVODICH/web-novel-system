# Configuration (`src/config`)

Global NestJS configuration module, typed environment validation, and reading anti-abuse policy defaults. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `config.module.ts` | `ConfigModule` | Global `@Module` providing `APP_CONFIG`, `CLOCK` (`SystemClock`), `CREDENTIAL_PROVIDER` (`PostgresCredentialProvider`), `MAIL_SENDER_PORT` (`SmtpMailAdapter` when `config.smtp` is present, otherwise `SesMailAdapter`), `MEDIA_STORAGE` (`LocalAssetBridgeMediaStorage` wrapping `S3MediaStorage` when `localAssetBridge` is enabled in non-production, otherwise `S3MediaStorage`), `ARCHIVE_STORAGE` (`S3ArchiveStorage`), `MEDIA_RECONCILIATION`, plus optional provider overrides for tests. |
| `env.ts` | `APP_CONFIG`, `AppConfig`, `SmtpConfig`, `loadConfig` | Validates required `DATABASE_URL`, `WEB_ORIGIN`, `JWT_SIGNING_KEY` (>= 32 chars, non-placeholder), `PORT`, `JWT_PREVIOUS_KEYS`, `RANKINGS_CURSOR_SECRET` (>= 32 bytes, distinct from `JWT_SIGNING_KEY`), `READING_TRUSTED_PROXIES`, `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`, `LOCAL_DEMO_PASSWORD` (loopback dev only), `RESET_TOKEN_OUTBOX_KEY` (64-hex in production; HMAC-derived in dev/test), `APP_URL`, SES/SMTP settings, S3/CloudFront media settings, `LOCAL_ASSET_BRIDGE` (prohibited in production), `REDIS_URL`, `TRUST_PROXY_HOPS`, and `INTERNAL_PROXY_SECRET`. |
| `reading-policy.ts` | `READING_DEFAULTS`, `ReadingPolicy`, `loadReadingPolicy` | Loads `ACTIVITY_*` env overrides (`ACTIVITY_TICKET_MIN_AGE_MS`, `ACTIVITY_TICKET_TTL_SECONDS`, `ACTIVITY_TICKETS_PER_ACTOR_MINUTE`, `ACTIVITY_EVENTS_PER_ACTOR_MINUTE`, `ACTIVITY_REQUESTS_PER_IP_MINUTE`, `ACTIVITY_DISTINCT_CHAPTERS_REVIEW_MINUTE`, `ACTIVITY_REVIEW_HOLD_SECONDS`) and enforces `ticketTtlSeconds * 1000 > minAgeMs`. |
