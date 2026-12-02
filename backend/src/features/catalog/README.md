# Catalog & Authoring (`src/features/catalog`)

Work authoring lifecycle (UC3.1–UC3.5), public novel discovery and search (UC6.1), home shelves, work statistics, taxonomies, and author profiles. Also contains empty placeholder subdir `mappers/` (`.gitkeep`-only).

> Note: Public discovery policies in [`public-work-policy.ts`](./public-work-policy.ts) and [`discovery.controller.ts`](./discovery.controller.ts) currently enforce `medium = 'novel'` (`text` chapters).

## Controllers & Routes

| File | Controller & Prefix | Endpoints |
| --- | --- | --- |
| `catalog.controller.ts` | `CatalogController` (`works`), `OwnedWorksController` (`me/works`), `TaxonomiesController` (`taxonomies`) | `POST /works`, `PATCH /works/:id/publication-status`, `PATCH /works/:id/visibility`, `DELETE /works/:id`, `POST /works/deletions`, `PATCH /works/:id`, `GET /works/:id/manuscript`, `GET /works/suggestions`, `GET /works/:id`, `POST /works/:id/views`, `GET /works`, `GET /me/works/:id/published-chapters`, `GET /me/works`, `GET /taxonomies` |
| `discovery.controller.ts` | `DiscoveryController` (`catalog/works`) | `GET /api/v1/catalog/works/:medium/:slug` |
| `home.controller.ts` | `HomeController` (`home`) | `GET /api/v1/home` (5 shelves capped at 12 works each) |
| `work-statistics.controller.ts` | `WorkStatisticsController` (`works`) | `GET /api/v1/works/:id/statistics` (`Cache-Control: no-store`) |
| `admin-work.controller.ts` | `AdminWorkController` (`admin/works`) | `PATCH /admin/works/:id/visibility`, `DELETE /admin/works/:id` |
| `authors.controller.ts` | `AuthorsController` (`authors`) | `GET /authors/by-username/:username`, `GET /authors/by-slug/:slug`, `GET /authors/:slug` |

## Services, Mappers, Repositories & Cross-Module Ports

- **Module:** `catalog.module.ts` (`CatalogModule`, `@Global()`, exports `CatalogCacheService`, `CATALOG_RANKING_ACCESS`, `PUBLIC_READER_ACCESS`, `PUBLIC_METRICS_WRITE`, `MEDIA_VISIBILITY`, `CHAPTER_WORK_ACCESS`).
- **Core authoring & lifecycle:** `catalog.service.ts` (`CatalogService`), `work-details.service.ts` (`WorkDetailsService`), `publication-status.service.ts` (`PublicationStatusService`), `work-visibility.service.ts` (`WorkVisibilityService`), `work-deletion.service.ts` (`WorkDeletionService`), `work-action-policy.ts` (`WorkActionPolicy`, `parseAdminAction`), `owned-published-chapters.service.ts` (`OwnedPublishedChaptersService`).
- **Public discovery, home, authors & stats:** `discovery.service.ts` (`DiscoveryService`), `discovery.repository.ts` (`DiscoveryRepository`, `publicSelect`), `home.service.ts` (`CatalogHomeService`, `homeQuery`), `catalog-cache.service.ts` (`CatalogCacheService`), `authors.service.ts` (`AuthorsService`), `work-statistics.service.ts` (`WorkStatisticsService`), `work-statistics.repository.ts` (`WorkStatisticsRepository`).
- **Cross-module adapters:** `catalog-chapter-access.ts` (`CatalogChapterAccess`), `catalog-visibility.service.ts` (`CatalogVisibilityService`), `public-reader-access.ts` (`CatalogPublicReaderAccess`), `public-metrics-writer.ts` (`CatalogPublicMetricsWriter`), `ranking-work-access.ts` (`CatalogRankingWorkAccess`).
- **Repositories, mappers & domain helpers:** `catalog.repository.ts` (`CatalogRepository`, `ownedInclude`, `publicPredicate`), `owned-work.mapper.ts` (`OwnedWorkMapper`), `public-work.mapper.ts` (`PublicWorkMapper`, `publicNumber`), `content-rating.ts` (`deriveContentRating`), `public-work-policy.ts` (re-exports `publicEligibility`), `work-language.ts` (`WORK_LANGUAGES`, `WorkLanguage`, `workLanguageSchema`, `normalizeWorkLanguage`).
- **DTOs & validation:** `create-novel.dto.ts` (`normalizeCreate`), `discovery.dto.ts` (`sort`, `DiscoveryQuery`, `parseDiscoveryQuery`, `parseSuggestions`, `parsePublicMode`), `owned-works.dto.ts` (`OwnedWorksQuery`, `parseOwnedQuery`), `publication-status.dto.ts` (`parseStatus`), `work-deletion.dto.ts` (`DeletionItem`, `parseDeletion`), `work-details.dto.ts` (`WorkDetailsPatch`, `parseWorkDetailsPatch`), `work-statistics.dto.ts` (`WorkStatistics`, `StatisticsAggregate`, `mapWorkStatistics`), `work-visibility.dto.ts` (`parseVisibility`).
