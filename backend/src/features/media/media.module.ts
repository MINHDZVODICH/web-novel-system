import { RetiredMediaService } from "./retired-media.service";
import { WorkObjectCleanupWorker } from "./work-object-cleanup.worker";
import { WORK_DELETION_MEDIA } from "../../shared/contracts/work-deletion";
import {
  CHAPTER_MEDIA_POLICY_READER,
  IMPORTED_PAGE_PREPARATION,
} from "../../shared/contracts/chapters";
import { ImportedPagePreparer } from "./imported-page-preparer";
import { MediaPolicyReader } from "./media-policy.service";
import { ChapterMediaAccess } from "./chapter-media-access";
import { CHAPTER_MEDIA_ACCESS } from "../../shared/contracts/chapters";
import { Global, Module } from "@nestjs/common";
import { MediaResultConsumer } from "./media-result-consumer";
import { MediaReconcileService } from "./media-reconcile.service";
import { MediaCleanupService } from "./media-cleanup.service";
import { MEDIA_URL_ACCESS, MEDIA_ACCESS } from "../../shared/contracts/media";
import { MediaService } from "./media.service";
import { MediaRepository } from "./media.repository";
import { MediaController } from "./media.controller";
@Global()
@Module({
  controllers: [MediaController],
  providers: [
    MediaService,
    RetiredMediaService,
    WorkObjectCleanupWorker,
    { provide: "WORK_OBJECT_CLEANUP", useExisting: WorkObjectCleanupWorker },
    { provide: WORK_DELETION_MEDIA, useExisting: RetiredMediaService },
    ImportedPagePreparer,
    MediaPolicyReader,
    { provide: CHAPTER_MEDIA_POLICY_READER, useExisting: MediaPolicyReader },
    { provide: IMPORTED_PAGE_PREPARATION, useExisting: ImportedPagePreparer },
    ChapterMediaAccess,
    { provide: CHAPTER_MEDIA_ACCESS, useExisting: ChapterMediaAccess },
    MediaRepository,
    MediaResultConsumer,
    MediaCleanupService,
    MediaReconcileService,
    { provide: MEDIA_ACCESS, useExisting: MediaService },
    { provide: MEDIA_URL_ACCESS, useExisting: MediaService },
  ],
  exports: [
    WORK_DELETION_MEDIA,
    WorkObjectCleanupWorker,
    "WORK_OBJECT_CLEANUP",
    CHAPTER_MEDIA_POLICY_READER,
    IMPORTED_PAGE_PREPARATION,
    ImportedPagePreparer,
    MediaService,
    MEDIA_ACCESS,
    MEDIA_URL_ACCESS,
    CHAPTER_MEDIA_ACCESS,
  ],
})
export class MediaModule {}
