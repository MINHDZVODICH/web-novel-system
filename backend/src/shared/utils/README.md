# Shared Utilities (`src/shared/utils`)

Low-level utility helpers used across HTTP controllers and rate-limiting services.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `client-ip.util.ts` | `RequestWithClientIp`, `normalizeIpAddress`, `extractClientIp` | Canonicalizes IPv4-mapped IPv6 addresses (`::ffff:...`) and IPv6 loopback (`::1` -> `127.0.0.1`), and extracts the client IP from framework-validated `req.ip` (respecting Express `trust proxy`) or `req.socket.remoteAddress` without trusting forged `X-Forwarded-For` headers directly. |
