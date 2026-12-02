# `frontend/tests`

Automated Playwright browser specifications (`*.spec.ts`) and Node unit/integration tests (`*.test.ts`).

## Playwright Browser Suites (`64` `*.spec.ts` files)

- **Default config (`../playwright.config.ts`):** Run with `npm test` (`playwright test`) from `frontend/`. Executes on `desktop` (`1440×1000`) and `mobile` (`390×844`) viewports against `npm run dev` on `http://127.0.0.1:3001` (override browser binary with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`).
- **Wired auth config (`../playwright.wire-auth.config.ts`):** Requires `TEST_DATABASE_URL`. Starts `../backend/test/test-server.ts` (`127.0.0.1:54601`) and Next.js dev (`127.0.0.1:54602`), matching `wire-auth-*.spec.ts` (`wire-auth-integration.spec.ts`, `wire-auth-password-admin.spec.ts`) by default or `PLAYWRIGHT_TEST_MATCH`.
- **Wired author config (`../playwright.wire-author.config.ts`):** Requires `TEST_DATABASE_URL`. Starts the same backend + frontend dev servers, matching `wire-author-browser.spec.ts` by default or `PLAYWRIGHT_TEST_MATCH`.

Coverage areas across the `.spec.ts` files:
- **Auth, account & admin:** `account-hydration.spec.ts`, `account-menu.spec.ts`, `admin-account.spec.ts`, `admin-contact.spec.ts`, `admin-management.spec.ts`, `admin-opencode.spec.ts`, `admin-users.spec.ts`, `auth-signup.spec.ts`, `local-account.spec.ts`, `review-workflow.spec.ts`, `wire-auth-integration.spec.ts`, `wire-auth-password-admin.spec.ts`.
- **Author Studio & wired author flows:** `author-studio.spec.ts`, `author-updated.spec.ts`, `author-use-cases.spec.ts`, `chapter-bulk-publish.spec.ts`, `chapter-publication.spec.ts`, `chapter-upload.spec.ts`, `cover-visibility.spec.ts`, `cover-zoom.spec.ts`, `create-details-sync.spec.ts`, `create-novel-refinement.spec.ts`, `local-chapter-label.spec.ts`, `manage-layout.spec.ts`, `merge-regressions.spec.ts`, `wire-author.spec.ts`, `wire-author-browser.spec.ts`.
- **Public catalog, profiles, navigation & removal checks:** `author-profile.spec.ts`, `bookmark-toolbar.spec.ts`, `chat-removal.spec.ts`, `chikari-novels.spec.ts`, `comment-threads.spec.ts`, `community-removal.spec.ts`, `customization-settings.spec.ts`, `customization-sync.spec.ts`, `dark-site-theme.spec.ts`, `demo-user-lists.spec.ts`, `interface.spec.ts`, `member-boundaries.spec.ts`, `member-features.spec.ts`, `profile-media.spec.ts`, `profile-overview-removal.spec.ts`, `profile-statistics.spec.ts`, `profile-style-unlocked.spec.ts`, `profile-works.spec.ts`, `public-expansion.spec.ts`, `search-filter-history.spec.ts`, `shelf-type-filters.spec.ts`, `theme.spec.ts`.
- **Reader & OpenCode translation:** `branch-integration.spec.ts`, `opencode-stream.spec.ts`, `reader-auto-color.spec.ts`, `reader-reference.spec.ts`, `reader-speech.spec.ts`, `reader-translation.spec.ts`, `reader-volume.spec.ts`.
- **AI Story Advisor:** `story-advisor.spec.ts`, `story-advisor-100.spec.ts`, `story-advisor-catalog.spec.ts`, `story-advisor-context.spec.ts`, `story-advisor-history.spec.ts`, `story-advisor-policy.spec.ts`, `story-advisor-reasons.spec.ts`, `story-advisor-session.spec.ts`.

## Node Unit & Contract Suites (`6` `*.test.ts` files)

These files use Node's built-in `node:test` and `node:assert/strict` (there is no Vitest setup in `frontend/`), along with `wire-author-test.tsconfig.json` for compiling `backend/` + `tests/` TypeScript targets:
- `opencode-cloud-proxy.test.ts` — Tests `/opencode/*` and `/opencode/active-model` proxy security, rate-limit, and SSM token helpers.
- `wire-author-contract.test.ts` — Standalone strict assertions for Author Studio DTO-to-manuscript mappings.
- `wire-author-live-integration.test.ts` — Author flow and optimistic concurrency tests against `../../backend/test/helpers/catalog-fixture`.
- `wire-author-provider-regression.test.ts` — `AuthorProvider` pagination, account-switch isolation, capability precedence, and unmount abort tests bundled with `esbuild` and run in headless Chromium.
- `wire-session-races.test.ts` — `SessionClient` refresh lock, abort, and race condition tests.
- `wire-session-unit.test.ts` — `SessionClient` token lifecycle, storage cache, and cross-tab channel tests.

## Subdirectories

- [`fixtures/`](./fixtures/README.md) — JSON route and Story Advisor test fixtures
- [`helpers/`](./helpers/README.md) — Playwright author helpers and mock OpenCode HTTP/SSE servers
- `screenshots/` — Visual test screenshot output (e.g., `login-desktop.png`)
