# `frontend/shared/auth`

Browser session lifecycle, token refresh coordination, and React session context.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `session-client.ts` | `SessionClient`, `sessionClient`, `subscribeSession`, `AuthUser`, `AuthSession`, `LoginInput`, `RegisterInput`, `SessionState` | Manages in-memory access tokens, `navigator.locks` + singleflight `/auth/refresh`, `/auth/login`, `/auth/logout`, `/me` reloads, and `BroadcastChannel("chikari-server-session-v1")` cross-tab synchronization |
| `session-provider.tsx` | `SessionProvider`, `useSession` | Client context provider bootstrapping `sessionClient` on mount and exposing `useSyncExternalStore` session state plus `login`, `logout`, `reloadUser`, and `refresh` |
