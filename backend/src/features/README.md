# Feature Modules (`src/features`)

Business-domain modules wired into [`AppModule`](../app.module.ts) following a modular monolith layout under `/api/v1`.

## Feature Subdirectories

| Module | Directory | Scope & Key Capabilities |
| --- | --- | --- |
| `AuthModule` | [`auth/`](./auth/README.md) | Registration, password login, Google OAuth PKCE flow, JWT access tokens, rotating refresh token families, and AES-256-GCM outbox password reset (`npm run auth:reset-worker`). |
| `CatalogModule` | [`catalog/`](./catalog/README.md) | Public discovery/search/home shelves, work authoring CRUD (UC3.1–UC3.5), publication status & visibility, atomic deletion, work statistics, taxonomies, and author profiles. |
| `ChaptersModule` | [`chapters/`](./chapters/README.md) | Chapter drafts, revisions, immediate/bulk/scheduled publication (`npm run chapters:publication-worker`), public reading access, and ZIP imports (`imports/`, `npm run chapters:import-worker`). |
| `CommunityModule` | [`community/`](./community/README.md) | Scoped work/chapter posts (comments, reviews, 1-level replies), votes, saved posts, and content reports. |
| `LibraryModule` | [`library/`](./library/README.md) | Bookmarks, reading status, 1–10 ratings, bookmark batch/import/export, history deletion/restoration, and rating aggregation worker (`npm run library:rating-worker`). |
| `ListsModule` | [`lists/`](./lists/README.md) | Public and private user reading lists, ordered items, and saved lists. |
| `MediaModule` | [`media/`](./media/README.md) | Staging image upload grants, completion & signed access URLs, SQS verification result consumer, and object/version GC workers (`npm run media:worker`). |
| `NotificationsModule` | [`notifications/`](./notifications/README.md) | User inbox notifications listing and single/batch read-state updates. |
| `PoliciesModule` | [`policies/`](./policies/README.md) | Public and admin-editable policy documents (`rules`, `privacy`, `author-terms`) with immutable revision history. |
| `RankingsModule` | [`rankings/`](./rankings/README.md) | Reader, author, and work leaderboards with HMAC-signed snapshot pagination and snapshot cleanup worker (`npm run rankings:maintenance`). |
| `ReadingModule` | [`reading/`](./reading/README.md) | Anti-abuse view/completion tickets and events, member reading history, admin quarantined-event review, and retention worker (`npm run reading:maintenance`). |
| `SupportModule` | [`support/`](./support/README.md) | Contact form submissions and admin triage for contact messages and feedback reviews. |
| `UsersModule` | [`users/`](./users/README.md) | Authenticated `/me` profile/settings/password/author-access/warning-preferences, social profiles/follows/blocks, and admin user management. |
