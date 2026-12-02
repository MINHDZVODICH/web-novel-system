# `frontend/tests/helpers`

Reusable Playwright auth/seed helpers and mock OpenCode HTTP/SSE servers for browser test suites.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `author.ts` | `id`, `body`, `manuscript`, `seed`, `login`, `saved`, `capture` | Deterministic `chikari-author-v1` localStorage seeding, demo login helper, manuscript fixture factory, and full-page screenshot + horizontal overflow assertion helper |
| `opencode-stream.ts` | `mockOpenCodeStream` | Local Node HTTP/SSE mock server for chapter translation streaming (`session.text.delta`, `session.text.ended`, `session.execution.succeeded`/`.failed`, disconnect, truncation, and provider auth failures) |
| `story-advisor-server.ts` | `createMockOpenCodeServer`, `MockStoryAdvisorServer` | Mock OpenCode server implementing `/api/event`, `/api/session`, `/prompt`, `/message`, `/interrupt`, and `DELETE` with configurable intent/recommendation payloads and transcript fault injection |
