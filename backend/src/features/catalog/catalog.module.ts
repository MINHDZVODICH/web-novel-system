import { CatalogRankingWorkAccess } from "./ranking-work-access";
import { CATALOG_RANKING_ACCESS } from "../../shared/contracts/rankings";
import { CatalogHomeService } from "./home.service";
import { HomeController } from "./home.controller";
import { DiscoveryController } from "./discovery.controller";
import { DiscoveryService } from "./discovery.service";
import { DiscoveryRepository } from "./discovery.repository";
import { PublicWorkMapper } from "./public-work.mapper";
import { CatalogPublicReaderAccess } from "./public-reader-access";
import { CatalogPublicMetricsWriter } from "./public-metrics-writer";
import { PUBLIC_READER_ACCESS } from "../../shared/contracts/reader-access";
import { PUBLIC_METRICS_WRITE } from "../../shared/contracts/public-metrics";
import { WorkStatisticsController } from "./work-statistics.controller";
import { WorkStatisticsService } from "./work-statistics.service";
import { WorkStatisticsRepository } from "./work-statistics.repository";
import { WorkDetailsService } from "./work-details.service";
import { OwnedPublishedChaptersService } from "./owned-published-chapters.service";
import { AdminWorkController } from "./admin-work.controller";
import { WorkActionPolicy } from "./work-action-policy";
import { WorkDeletionService } from "./work-deletion.service";
import { WorkVisibilityService } from "./work-visibility.service";
import { PublicationStatusService } from "./publication-status.service";
import { CatalogChapterAccess } from "./catalog-chapter-access";
import { CHAPTER_WORK_ACCESS } from "../../shared/contracts/chapters";
import { Global, Module } from "@nestjs/common";
import { CatalogVisibilityService } from "./catalog-visibility.service";
import { MEDIA_VISIBILITY } from "../../shared/contracts/media";
import {
  OwnedWorksController,
  TaxonomiesController,
  CatalogController,
} from "./catalog.controller";
import { AuthorsController } from "./authors.controller";
import { AuthorsService } from "./authors.service";
import { CatalogService } from "./catalog.service";
import { CatalogCacheService } from "./catalog-cache.service";
import { CatalogRepository } from "./catalog.repository";
import { OwnedWorkMapper } from "./owned-work.mapper";
@Global()
@Module({
  controllers: [
    HomeController,
    DiscoveryController,
    WorkStatisticsController,
    CatalogController,
    OwnedWorksController,
    TaxonomiesController,
    AdminWorkController,
    AuthorsController,
  ],
  providers: [
    AuthorsService,
    CatalogRankingWorkAccess,
    { provide: CATALOG_RANKING_ACCESS, useExisting: CatalogRankingWorkAccess },
    CatalogHomeService,
    DiscoveryService,
    DiscoveryRepository,
    PublicWorkMapper,
    CatalogPublicReaderAccess,
    CatalogPublicMetricsWriter,
    { provide: PUBLIC_READER_ACCESS, useExisting: CatalogPublicReaderAccess },
    { provide: PUBLIC_METRICS_WRITE, useExisting: CatalogPublicMetricsWriter },
    WorkStatisticsService,
    WorkStatisticsRepository,
    CatalogService,
    CatalogCacheService,
    PublicationStatusService,
    WorkVisibilityService,
    WorkDeletionService,
    WorkActionPolicy,
    WorkDetailsService,
    OwnedPublishedChaptersService,
    CatalogChapterAccess,
    { provide: CHAPTER_WORK_ACCESS, useExisting: CatalogChapterAccess },
    CatalogRepository,
    OwnedWorkMapper,
    CatalogVisibilityService,
    { provide: MEDIA_VISIBILITY, useExisting: CatalogVisibilityService },
  ],
  exports: [
    CatalogCacheService,
    CATALOG_RANKING_ACCESS,
    PUBLIC_READER_ACCESS,
    PUBLIC_METRICS_WRITE,
    MEDIA_VISIBILITY,
    CHAPTER_WORK_ACCESS,
  ],
})
export class CatalogModule {}
