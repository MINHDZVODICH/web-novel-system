import { ReadingRankingStatisticsReader } from "./ranking-statistics";
import { READING_RANKING_STATISTICS } from "../../shared/contracts/rankings";
import { ReadingReviewService } from "./reading-review.service";
import { ReadingReviewController } from "./reading-review.controller";
import { ReadingRetentionWorker } from "./reading-retention.worker";
import { HistoryRepository } from "./history.repository";
import { HistoryService } from "./history.service";
import { HistoryController } from "./history.controller";
import { ReadingRatePolicy } from "./reading-rate-policy";
import { ReadingEventRepository } from "./reading-event.repository";
import { ReadingEventService } from "./reading-event.service";
import { Global, Module } from "@nestjs/common";
import { ReadingController } from "./reading.controller";
import { ReadingIdentityService } from "./reading-identity.service";
import { ReadingTicketService } from "./reading-ticket.service";
@Global()
@Module({
  exports: [READING_RANKING_STATISTICS],
  controllers: [ReadingController, HistoryController, ReadingReviewController],
  providers: [
    ReadingRankingStatisticsReader,
    {
      provide: READING_RANKING_STATISTICS,
      useExisting: ReadingRankingStatisticsReader,
    },
    ReadingReviewService,
    ReadingRetentionWorker,
    HistoryRepository,
    HistoryService,
    ReadingRatePolicy,
    ReadingEventRepository,
    ReadingEventService,
    ReadingIdentityService,
    ReadingTicketService,
  ],
})
export class ReadingModule {}
