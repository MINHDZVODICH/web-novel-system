import { RankingCleanupWorker } from "./ranking-cleanup.worker";
import { RankingsController } from "./rankings.controller";
import { RankingsService } from "./rankings.service";
import { RankingPageRepository } from "./ranking-page.repository";
import { Module } from "@nestjs/common";
import { RankingCursorCodec } from "./ranking-cursor";
import { RankingSnapshotRepository } from "./ranking-snapshot.repository";
import { RankingSnapshotService } from "./ranking-snapshot.service";
@Module({
  controllers: [RankingsController],
  providers: [
    RankingCleanupWorker,
    RankingsService,
    RankingPageRepository,
    RankingCursorCodec,
    RankingSnapshotRepository,
    RankingSnapshotService,
  ],
})
export class RankingsModule {}
