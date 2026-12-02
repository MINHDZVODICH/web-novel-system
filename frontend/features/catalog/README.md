# `frontend/features/catalog`

Public novel catalog, search, rankings, taxonomy fetchers, and DTO-to-UI adapters.

| File | Key Exports |
| --- | --- |
| `public-catalog-adapter.ts` | `PublicWork`, `PublicWorkTaxonomy`, `PublicWorkAuthor`, `PublicChapterSummary`, `PublicChapterRead`, `SearchWorksParams`, `RankingBoardEndpoint`, `RankingPeriodParam`, `RankingPersonItem`, `RankingWorkItem`, `RankingEntryDto`, `RankingPageResult`, `getApiBaseUrl`, `universalFetcher`, `stableNumericId`, `formatCompactNumber`, `normalizeMediaUrl`, `publicWorkToBook`, `publicWorkToSeries`, `publicWorkToBookDetail`, `publicChapterToReaderChapter`, `publicWorkToAdvisorNovel`, `fetchPublicWork`, `fetchPublicChapters`, `searchPublicWorks`, `fetchTaxonomies`, `fetchRankings` |
| `use-available-novels.ts` | `useAvailableNovels` — client hook resolving a list of novel slugs against `/catalog/works/novel/[slug]` while respecting `usePreferences().discovery.ratings` |

`universalFetcher` routes requests to `API_INTERNAL_BASE_URL` (default `http://127.0.0.1:4000`) during SSR and uses same-origin relative `/api/v1` paths in the browser. Both `searchPublicWorks` and the adapters enforce `medium: "novel"`.
