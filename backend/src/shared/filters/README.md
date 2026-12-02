# Exception Filters (`src/shared/filters`)

Global NestJS exception handling translating `ApiFailure` and framework exceptions into consistent JSON error envelopes. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `api-exception.filter.ts` | `ApiFailure`, `ApiExceptionFilter` | Registered globally in [`configureApp`](../../app.factory.ts). Emits `{ status: "unavailable" }` for `/health/*` errors; otherwise returns `{ success: false, error: { code, message, details }, meta: { requestId } }` and sets the `Retry-After` HTTP header on `429` responses carrying `details.retryAfterSeconds`. |
