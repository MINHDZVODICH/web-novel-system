# Chapters & Publication Scheduling (`src/features/chapters`)

Chapter draft editing, immutable revision management, immediate/bulk/scheduled chapter publication, public reading access, and ZIP archive imports (UC3.4).

## Controllers & Routes

| File | Controller & Prefix | Endpoints |
| --- | --- | --- |
| `chapters.controller.ts` | `ChaptersController` (`works/:workId/chapters`, `SessionGuard`) | `POST :chapterId/publications`, `POST :chapterId/schedule`, `DELETE :chapterId/schedule`, `POST` (create), `GET :chapterId/draft`, `PATCH :chapterId/draft` |
| `chapters.controller.ts` | `OwnedChaptersController` (`me/works/:workId/chapters`, `SessionGuard`) | `GET` (list author's chapters) |
| `chapters.controller.ts` | `ChapterSelectionController` (`works/:workId/chapter-publications`, `SessionGuard`) | `POST` (bulk publish now or schedule `kind: "later"`) |
| `chapters.controller.ts` | `PublicChaptersController` (`works/:workId/chapters`) | `GET` (public list), `GET :chapterId` (public chapter read) |
| `chapters.controller.ts` | `NumericChapterController` (`reading/works/:workId/chapters`) | `GET :number` (public numeric chapter read) |

## Services, Domain Logic & Worker

- **Module:** `chapters.module.ts` (`ChaptersModule`, `@Global()`, exports `PUBLISHED_READING_ACCESS`, `CHAPTER_MEDIA_VISIBILITY`, `ChapterDraftService`, `ChapterCommandService`, `ChaptersRepository`).
- **Services & repositories:** `chapter-command.service.ts` (`ChapterCommandService`, `commandHash`, `versionConflict`), `chapter-draft.service.ts` (`ChapterDraftService`), `chapter-publication.service.ts` (`ChapterPublicationService`), `chapter-read.service.ts` (`ChapterReadService`), `chapter-schedule.service.ts` (`ChapterScheduleService`), `chapters.repository.ts` (`ChaptersRepository`), `chapter-schedule.repository.ts` (`ChapterScheduleRepository`, `futurePublicationTime`, `scheduleRevision`).
- **Cross-module adapters & state:** `published-reading-access.ts` (`ChaptersPublishedReadingAccess`), `chapter-media-visibility.ts` (`ChapterMediaVisibility`), `chapter-state.ts` (`contentIdentity`, `chapterState`), `chapter-title-claims.ts` (`refreshChapterTitleClaims`), `publication-mutation.ts` (`validatePublication`, `publishRevision`), `chapters.dto.ts` (Zod schemas and `normalizeDraft`).
- **Scheduled publication worker:** `publication-worker.ts` (`ChapterPublicationWorker`, `PublicationOutcome`) and `publication-worker-cli.ts` (`npm run chapters:publication-worker`, polls `runOnce({ limit: 20 })` every 1s).
- **Subdirectory:** [`imports/`](./imports/README.md) — ZIP archive validation, upload grants, and background chapter import processing.
