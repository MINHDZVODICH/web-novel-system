# `frontend/shared/api`

HTTP transport, OpenAPI schema definitions, and domain error formatting for `/api/v1`.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `client.ts` | `apiRequest`, `configureAuthInterceptors`, `ApiError`, `ApiEnvelope`, `ApiMeta`, `ApiOptions` | Fetch wrapper prefixing `/api/v1`, handling JSON/FormData bodies, envelope validation (`success`/`data`/`meta`), and singleflight 401 token refresh retries |
| `errors.ts` | `authorError` | Maps `ApiError` codes (`QUOTA_409`, `AUTHOR_403`) and generic errors to user-facing Author Studio messages |
| `generated.d.ts` | `paths`, `operations`, `components` | Auto-generated OpenAPI TypeScript definitions (`openapi-typescript`; do not edit manually) |
| `policy-document.ts` | `PolicyDocument` | Type helper preserving the full `PolicyBlock[]` array on top of `generated.d.ts` |
