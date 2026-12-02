# Authentication & Authorization Guards (`src/shared/guards`)

NestJS `CanActivate` guards protecting authenticated member and admin endpoints. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `session.guard.ts` | `SessionGuard`, `extractBearerToken` | Parses `Authorization: Bearer <token>` (throwing `401 AUTH_401` on missing/malformed headers), validates the session via `SESSION_AUTHENTICATOR`, and attaches `request.principal`. |
| `admin.guard.ts` | `AdminGuard` | Authenticates the Bearer session via `SESSION_AUTHENTICATOR`, attaches `request.principal`, and verifies current server-side admin role in PostgreSQL via `IDENTITY_READER.assertAdmin(principal)`. |
