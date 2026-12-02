# `frontend/features/chapters`

Author-side chapter API client and DTO definitions for drafts, publishing, scheduling, and bulk operations.

| File | Key Exports |
| --- | --- |
| `api.ts` | `importChapterArchive`, `listOwnedChapters`, `listAllOwnedChapters`, `listOwnedPublishedChapters`, `getChapterDraft`, `getPublishedChapter`, `createChapterDraft`, `saveChapterDraft`, `publishChapter`, `scheduleChapter`, `cancelChapterSchedule`, `bulkPublishChapters`, `bulkScheduleChapters` |
| `models.ts` | `DraftContent`, `DraftInput`, `ChapterSummary`, `ChapterDraft`, `NewChapterInput`, `SaveChapterInput`, `PublicationInput`, `ScheduleInput`, `PublishedChapterSnapshot`, `OwnedPublishedChapterSummary` |

Write operations pass `Idempotency-Key` headers and optimistic version guards (`expectedVersion` / `expectedWorkVersion`) via `apiRequest`.
