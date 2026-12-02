# Authentication (`src/features/auth`)

Account registration, scrypt password authentication, Google OAuth 2.0 PKCE sign-in, rotating refresh token families, short-lived JWT access tokens, and outbox-backed password reset. Also includes empty placeholder subdir `mappers/` (`.gitkeep`-only).

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `auth.module.ts` | `AuthModule` | Global `@Module` registering `AuthController` and `GoogleAuthController`, providing and exporting `AuthService`, `CookiePolicy`, `RateLimiterService`, `PasswordResetService`, `SessionGuard`, `AdminGuard`, `SESSION_AUTHENTICATOR`, `AUTH_CREDENTIAL_ACTIONS`, and `SESSION_COOKIE_CLEARER`. |
| `auth.controller.ts` | `AuthController`: `POST /api/v1/auth/register`, `login`, `refresh`, `logout`, `password-resets`, `password-reset-confirmations` | Handles credential registration/login, Origin + `application/json`-checked cookie refresh/logout, and rate-limited password reset request/confirmation. |
| `google-auth.controller.ts` | `GoogleAuthController`, `generateOAuthTemporaryPassword`: `GET /api/v1/auth/google/start`, `callback` | Implements Google OAuth 2.0 + OIDC PKCE flow (`google_flow` HttpOnly cookie, JWKS ID-token verification, account provisioning/linking, and outbox-dispatched temporary passwords). |
| `auth.service.ts` | `AuthService`, `AUTH_SESSION_ISSUER`, `SessionIssuer`, `SessionGrant` | Coordinates registration, login (including `local-demo:` dev-only bypass when `LOCAL_DEMO_PASSWORD` is configured), password verification/change, and session revocation. |
| `registration.service.ts` | `RegistrationService` | Creates new active user accounts with scrypt credentials and initial session issuance inside serialized PostgreSQL transactions. |
| `session.service.ts` | `SessionService` | Issues 900s Bearer access JWTs and 30-day `RefreshFamily` chains with single-use refresh token rotation and reuse-detection revocation. |
| `jwt.service.ts` | `JwtService` | Signs (`HS256` via `jose`) and verifies access tokens with `JWT_SIGNING_KEY`, `JWT_KEY_ID`, and rotation fallback via `JWT_PREVIOUS_KEYS`. |
| `cookie-policy.ts` | `CookiePolicy`, `CookieReply` | Reads/sets/clears HttpOnly refresh cookies (`__Secure-refresh` in production, `refresh` otherwise; `Path=/api/v1/auth`) and validates `Origin === WEB_ORIGIN`. |
| `password-reset.service.ts` | `PasswordResetService`, `encryptToken`, `decryptToken` | Rate-limits reset requests (5 per 15m per IP/email), writes AES-256-GCM encrypted outbox events to eliminate timing oracles, processes batches (`MAX_OUTBOX_ATTEMPTS = 5`, exponential backoff up to 1h, deadletter marking), and atomically applies reset tokens. |
| `password-reset-outbox-cli.ts` | Worker CLI entrypoint | Loops `PasswordResetService.processOutboxBatch(20)` every 1s with graceful `SIGINT`/`SIGTERM` shutdown (`npm run auth:reset-worker`). |
| `auth.repository.ts` | `AuthRepository` | Queries users by normalized login identifier (`usernameKey` / `emailKey`). |
| `auth.dto.ts` | `parseRegister`, `parseLogin`, `parsePasswordChange`, `parseResetRequest`, `parseResetConfirm` | Zod schemas and parsers for auth payloads. |
