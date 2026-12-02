# Chapter ZIP Imports (`src/features/chapters/imports`)

Presigned S3 and direct-upload novel ZIP chapter ingestion, strict ZIP/DOCX parsing, background import worker, and commit workflow.

> Note: `ChapterImportWorker` currently accepts only `novel_zip` archives; non-novel ZIP kinds are explicitly rejected with a comic-import retirement message.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `chapter-import.controller.ts` | `WorkChapterImportController` (`works/:workId/chapter-imports`), `ChapterImportController` (`chapter-imports`) | Routes (`SessionGuard`): `POST /works/:workId/chapter-imports`, `POST /works/:workId/chapter-imports/direct` (multipart ZIP up to 10 MB), `POST /chapter-imports/:importId/commit`, `GET /chapter-imports/:importId`, `POST /chapter-imports/:importId/completion` (requires `Idempotency-Key` UUID). |
| `chapter-import.service.ts` | `ChapterImportService` | Validates `novel_zip` import requests, enforces `ChapterMediaPolicyReader` version alignment, creates `chapter_imports` jobs + presigned `ArchiveStorage` upload grants, and marks completion using exact S3 `VersionId`. |
| `chapter-import-commit.service.ts` | `ChapterImportCommitService` | Commits parsed chapters into draft chapters/revisions (`commit`) and supports synchronous single-request ZIP upload (`importArchive`). |
| `chapter-import.repository.ts` | `ChapterImportRepository` | Exposes `DatabaseService` for import job persistence. |
| `chapter-import-worker.ts` | `ChapterImportWorker` | Claims `processing` import jobs with leased locks and 15s lease renewal (`15 minute` max runtime), validates compressed/expanded sizes, runs `readNovelArchive`, stores manifest or structured `errors`, and reconciles/cleans expired imports. |
| `import-worker-cli.ts` | Worker CLI entrypoint | Runs `ChapterImportWorker.runOnce({ limit: 1 })` every 1s (`npm run chapters:import-worker`). |
| `zip-reader.ts` | `readZip`, `ZipValidationError`, `crc32`, `ZipEntry`, `ZipLimits`, `ZipEntryBytes` | Hardened streaming ZIP parser rejecting ZIP64, multi-disk archives, symlinks, encrypted entries, path traversal, overlapping local records, and CRC/size mismatches. |
| `novel-document-reader.ts` | `readNovelArchive` | Parses `.txt` (UTF-8) and `.docx` (`word/document.xml` with strict DTD/entity rejection) entries inside novel ZIP archives. |
| `comic-archive-reader.ts` | `readComicArchive` | Legacy comic page archive parser retained for reference/tests while comic ZIP imports remain retired. |
| `archive-names.ts` | `numberedEntries`, `NumberedEntry` | Extracts and validates numbered chapter/page filenames inside ZIP archives. |
