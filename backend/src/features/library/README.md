# Reader Library & Rating Aggregation (`src/features/library`)

Authenticated reader bookmarks, reading status, 1–10 decimal ratings, bulk/import/export bookmark tools, reading history deletion/restoration, and periodic public rating snapshot refresh.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `library.module.ts` | `LibraryModule` | Registers `LibraryController`, `MeBookmarksController`, `MeHistoryController`, and library services/worker. |
| `library.controller.ts` | `LibraryController` (`me`, `SessionGuard`): `GET /me/work-interactions/:id`, `PUT /me/bookmarks/:id`, `DELETE /me/bookmarks/:id`, `PUT /me/ratings/:id` | Single-work interaction state read/mutations with optimistic `expectedVersion`. |
| `me-bookmarks.controller.ts` | `MeBookmarksController` (`me`, `SessionGuard`): `GET /me/bookmarks`, `GET /me/bookmarks/stats`, `POST /me/bookmark-batches`, `POST /me/bookmark-imports`, `GET /me/bookmark-export` | Paginated bookmark library listing, status counts, batch updates, JSON import, and export. |
| `me-history.controller.ts` | `MeHistoryController` (`me`, `SessionGuard`): `DELETE /me/history/:workId/chapters/:chapterId`, `DELETE /me/history`, `POST /me/history-restorations` | Soft-deletes per-chapter/all reading history and restores soft-deleted batches. |
| `library.service.ts` | `LibraryService` | Applies `bookmark` / `unbookmark` / `rate` commands under user→work locking, updates `PublicMetricsWrite` bookmark counts, and marks dirty rating generations. |
| `me-bookmarks.service.ts` | `MeBookmarksService` | Implements filtered bookmark queries, stats aggregation, batch status/removal operations, import, and export. |
| `me-history.service.ts` | `MeHistoryService` | Manages reading history soft-deletion and batch restoration. |
| `library.repository.ts` | `LibraryRepository`, `StateRow` | Locks and persists `user_work_states` rows. |
| `library-work.loader.ts` | `LibraryWorkLoader` | Loads public work summaries/metadata for bookmark and history views. |
| `library.dto.ts` | `LibraryState`, `LibraryCommand`, `parseLibrary`, `libraryWorkId` | Zod validation for library mutations (`rating` 1–10 in `0.1` steps or `null`, `expectedVersion`). |
| `rating-refresh.worker.ts` | `RatingRefreshWorker` | Recomputes public `ratingSumTenths` / `ratingCount` snapshots across dirty `work_id` batches (`runCycle`, `runOnce`, `refresh`). |
| `rating-refresh-cli.ts` | Worker CLI entrypoint | Runs `RatingRefreshWorker.runCycle()` once (`--once`) or every 30 minutes (`npm run library:rating-worker`). |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
