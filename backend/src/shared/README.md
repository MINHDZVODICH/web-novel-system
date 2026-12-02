# Shared Cross-Module Primitives (`src/shared`)

Cross-cutting HTTP plumbing, OpenAPI-derived TypeScript contracts, module port tokens, domain lock/visibility policies, IP normalization, and validation helpers shared across [`src/core`](../core/README.md) and [`src/features`](../features/README.md).

## Subdirectories

| Directory | Purpose |
| --- | --- |
| [`contracts/`](./contracts/README.md) | OpenAPI-generated types (`generated.d.ts`) and cross-module NestJS port interfaces and DI `Symbol` tokens. |
| [`filters/`](./filters/README.md) | Global Nest exception filter (`ApiExceptionFilter`) and domain error class (`ApiFailure`). |
| [`guards/`](./guards/README.md) | Authentication and authorization guards (`SessionGuard`, `AdminGuard`). |
| [`interceptors/`](./interceptors/README.md) | Standard `{ success: true, data, meta }` HTTP response envelope (`EnvelopeInterceptor`, `ApiResult`). |
| [`policies/`](./policies/README.md) | Shared PostgreSQL eligibility predicates (`publicEligibility`) and lock-ordering helpers (`lockReaderUsers`). |
| [`utils/`](./utils/README.md) | Trusted-proxy-aware client IP extraction (`extractClientIp`, `normalizeIpAddress`). |
| [`validation/`](./validation/README.md) | Strict UUID format validation (`isUUID`). |
| `pipes/` | Reserved placeholder directory (currently contains only `.gitkeep`). |
