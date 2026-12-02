# Response Envelope Interceptor (`src/shared/interceptors`)

Global NestJS response interceptor wrapping controller return values in the API envelope. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `envelope.interceptor.ts` | `ApiResult`, `EnvelopeInterceptor` | Registered globally in [`configureApp`](../../app.factory.ts). Leaves `/health/*` responses unwrapped; wraps all other responses as `{ success: true, data, meta: { ...resultMeta, requestId } }` while unpacking `ApiResult` instances. |
