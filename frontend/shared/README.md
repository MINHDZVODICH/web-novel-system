# `frontend/shared`

Cross-feature infrastructure for typed backend HTTP communication and client session management.

| Subdirectory | Responsibility |
| --- | --- |
| [`api/`](./api/README.md) | Typed `/api/v1` HTTP client, OpenAPI generated schema types, and error helpers |
| [`auth/`](./auth/README.md) | Singleflight token refresh, cross-tab session synchronization, and `SessionProvider` / `useSession` |
