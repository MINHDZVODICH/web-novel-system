import { RatingRefreshWorker } from "./rating-refresh.worker";
import { Module } from "@nestjs/common";
import { LibraryController } from "./library.controller";
import { LibraryService } from "./library.service";
import { LibraryRepository } from "./library.repository";
import { LibraryWorkLoader } from "./library-work.loader";
import { MeBookmarksController } from "./me-bookmarks.controller";
import { MeBookmarksService } from "./me-bookmarks.service";
import { MeHistoryController } from "./me-history.controller";
import { MeHistoryService } from "./me-history.service";

@Module({
  controllers: [LibraryController, MeBookmarksController, MeHistoryController],
  providers: [
    RatingRefreshWorker,
    LibraryService,
    LibraryRepository,
    LibraryWorkLoader,
    MeBookmarksService,
    MeHistoryService,
  ],
})
export class LibraryModule {}
