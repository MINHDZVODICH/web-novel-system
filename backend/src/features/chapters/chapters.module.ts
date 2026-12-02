import { ChaptersPublishedReadingAccess } from "./published-reading-access";
import { PUBLISHED_READING_ACCESS } from "../../shared/contracts/published-reading";
import { ChapterPublicationWorker } from "./publication-worker";
import { ChapterScheduleService } from "./chapter-schedule.service";
import { ChapterScheduleRepository } from "./chapter-schedule.repository";
import { CHAPTER_MEDIA_VISIBILITY } from "../../shared/contracts/chapters";
import { ChapterMediaVisibility } from "./chapter-media-visibility";
import { ChapterPublicationService } from "./chapter-publication.service";
import { ChapterReadService } from "./chapter-read.service";
import { ChapterImportCommitService } from "./imports/chapter-import-commit.service";
import { ChapterImportWorker } from "./imports/chapter-import-worker";
import { ChapterImportService } from "./imports/chapter-import.service";
import { ChapterImportRepository } from "./imports/chapter-import.repository";
import {
  ChapterImportController,
  WorkChapterImportController,
} from "./imports/chapter-import.controller";
import { Global, Module } from "@nestjs/common";
import {
  ChapterSelectionController,
  PublicChaptersController,
  NumericChapterController,
  ChaptersController,
  OwnedChaptersController,
} from "./chapters.controller";
import { ChapterDraftService } from "./chapter-draft.service";
import { ChapterCommandService } from "./chapter-command.service";
import { ChaptersRepository } from "./chapters.repository";
@Global()
@Module({
  controllers: [
    ChapterSelectionController,
    PublicChaptersController,
    NumericChapterController,
    ChaptersController,
    OwnedChaptersController,
    ChapterImportController,
    WorkChapterImportController,
  ],
  providers: [
    ChaptersPublishedReadingAccess,
    {provide:PUBLISHED_READING_ACCESS,useExisting:ChaptersPublishedReadingAccess},
    ChapterPublicationService,
    ChapterScheduleService,
    ChapterScheduleRepository,
    ChapterPublicationWorker,
    ChapterReadService,
    ChapterMediaVisibility,
    { provide: CHAPTER_MEDIA_VISIBILITY, useExisting: ChapterMediaVisibility },
    ChapterDraftService,
    ChapterCommandService,
    ChaptersRepository,
    ChapterImportWorker,
    ChapterImportService,
    ChapterImportRepository,
    ChapterImportCommitService,
  ],
  exports: [
    PUBLISHED_READING_ACCESS,
    CHAPTER_MEDIA_VISIBILITY,
    ChapterDraftService,
    ChapterCommandService,
    ChaptersRepository,
  ],
})
export class ChaptersModule {}
