# Media Pipeline & Cleanup (`src/features/media`)

Private staging image upload grants (`cover`, `avatar`, `banner`), signed CloudFront/local delivery URLs, SQS verification result ingestion, and durable versioned S3/archive object cleanup (`npm run media:worker`). Also includes empty placeholder subdir `mappers/` (`.gitkeep`-only).

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `media.module.ts` | `MediaModule` | Global `@Module` registering `MediaController` and exporting `MEDIA_ACCESS`, `MEDIA_URL_ACCESS`, `CHAPTER_MEDIA_ACCESS`, `CHAPTER_MEDIA_POLICY_READER`, `IMPORTED_PAGE_PREPARATION`, `WORK_DELETION_MEDIA`, and `WorkObjectCleanupWorker`. |
| `media.controller.ts` | `MediaController` (`media`): `POST /media/uploads`, `POST /media/uploads/:id/completion`, `POST /media/uploads/:id/local-file`, `GET /media/local-files/:name`, `GET /media/:id/access` | Issues presigned upload grants (and local dev multipart upload/serving routes) and returns short-lived signed access URLs. |
| `media.service.ts` | `MediaService`, `mediaNotFound` | Validates `cover` (JPEG/PNG <= 5 MiB), `avatar` (JPEG/PNG/WebP <= 2 MiB), and `banner` (JPEG/PNG/WebP <= 5 MiB) upload requests, enforces visibility/ownership, attaches/replaces work covers, and signs access URLs. |
| `media.repository.ts` | `MediaRepository` | Locks and persists `media_assets`, `media_discarded_versions`, and `media_receipts`. |
| `media-policy.service.ts` | `MediaPolicyReader` | Reads versioned `ChapterMediaPolicy` records and `chapter_media_policy_current`. |
| `chapter-media-access.ts` | `ChapterMediaAccess` | Implements `CHAPTER_MEDIA_ACCESS` (`ChapterMediaAccess`) for validating chapter page slots and asset references. |
| `imported-page-preparer.ts` | `ImportedPagePreparer` | Implements `IMPORTED_PAGE_PREPARATION` to verify and persist imported page assets. |
| `media-result-consumer.ts` | `MediaResultConsumer`, `applyMediaResult` | Validates SQS verification payloads from `lambdas/image-verifier`, updates `media_assets` or delegates retired assets, records `media_discarded_versions`, and ACKs only after commit. |
| `media-reconcile.service.ts` | `MediaReconcileService` | Acquires `job_leases` (`media-reconcile`) and requeues pending non-local assets older than 5 minutes for S3 version verification. |
| `media-cleanup.service.ts` | `MediaCleanupService` | Prunes expired import references/old chapter schedules/command receipts, and deletes orphan `ready`/`rejected` media assets and `media_discarded_versions` older than 24 hours. |
| `retired-media.service.ts` | `RetiredMediaService` | Implements `WORK_DELETION_MEDIA` (`retire`, `purge`, `enqueue`, `acceptResult`) for atomic work deletion media retirement and late-arrival cleanup. |
| `work-object-cleanup.worker.ts` | `WorkObjectCleanupWorker` | Processes leased `work_object_cleanup_jobs` (exact S3 version deletion plus hourly recurring `scan` jobs) with exponential retry (`1/5/15/30/60s`). |
| `media-worker.ts` | Worker CLI entrypoint | Runs `MediaReconcileService.sweep(20)`, `MediaCleanupService.sweep(20)`, `WorkObjectCleanupWorker.runOnce({ limit: 20 })`, and long-polls `MEDIA_RESULT_QUEUE_URL` via SQS (`npm run media:worker`). |
