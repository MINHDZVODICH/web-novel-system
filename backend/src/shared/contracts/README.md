# Shared Contracts & Port Tokens (`src/shared/contracts`)

OpenAPI-generated schema types and cross-feature dependency-inversion interfaces (`Symbol` injection tokens + TypeScript ports) preventing direct coupling between feature modules. Also contains `.gitkeep`.

## Files

| File | Key Exports & Purpose |
| --- | --- |
| `generated.d.ts` | Generated TypeScript schema definitions from `docs/openapi.yaml`. Regenerate with `npm run contracts:generate`. |
| `auth.ts` | `AuthUser`, `PublicUser`, `AuthorProfile`, `AdminUser`, `UserSettings`, `SettingsPatch`, `ProfilePatch`, `PasswordInput`, `ResetInput`, `ResetConfirmationInput`, `AuthSession`, `RegisterInput`, `LoginInput`, `Principal`, `IDENTITY_READER` (`IdentityReader`), `SESSION_AUTHENTICATOR` (`SessionAuthenticator`), `AUTH_CREDENTIAL_ACTIONS` (`AuthCredentialActions`), `SESSION_COOKIE_CLEARER` (`SessionCookieClearer`). |
| `author-access.ts` | `AuthorCapabilities`, `AUTHOR_READ_ACCESS` (`AuthorReadAccess`), `AUTHOR_WRITE_ACCESS` (`AuthorWriteAccess`), `ADMIN_WORK_ACCESS` (`AdminWorkAccess`). |
| `catalog.ts` | `ContentRating`, `CreateNovelInput`, `OwnedWork`, `PublicWork`, `PolicyDocument`, `CreateNovelResult`. |
| `chapters.ts` | `DraftInput`, `NewChapterInput`, `SaveChapterInput`, `PublicationInput`, `ScheduleInput`, `ChapterDraft`, `ChapterMediaPolicy`, `PageSlotInput`, `WorkChapterContext`, `VerifiedPage`, `CHAPTER_WORK_ACCESS` (`ChapterWorkAccess`), `CHAPTER_MEDIA_ACCESS` (`ChapterMediaAccess`), `SCHEDULED_AUTHOR_ACCESS` (`ScheduledAuthorAccess`), `CHAPTER_MEDIA_POLICY_READER` (`ChapterMediaPolicyReader`), `IMPORTED_PAGE_PREPARATION` (`ImportedPagePreparation`), `CHAPTER_MEDIA_VISIBILITY`. |
| `clock.ts` | `CLOCK`, `Clock`, `SystemClock` (injectable time source for deterministic worker/service tests). |
| `media.ts` | `MediaAsset`, `ReadyCover`, `MEDIA_ACCESS` (`MediaAccess`), `MEDIA_VISIBILITY` (`MediaVisibility`), `MEDIA_URL_ACCESS` (`MediaUrlAccess`). |
| `policies.ts` | `POLICY_ACCESS` (`PolicyAccess`). |
| `policy-document.ts` | `PolicyDocument`. |
| `public-metrics.ts` | `PUBLIC_METRICS_WRITE` (`PublicMetricsWrite`). |
| `published-reading.ts` | `PublishedReadingSnapshot`, `ChapterLink`, `PUBLISHED_READING_ACCESS` (`PublishedReadingAccess`). |
| `rankings.ts` | `RankingBoard`, `RankingPeriodId`, `RankingMode`, `RankingWindow`, `RankingScore`, `RankingCandidate`, `RankedCandidate`, `RankingPerson`, `RankingWork`, `SnapshotRequest`, `RankingSnapshot`, `RankingEntry`, `RankingPage`, `RANKING_PEOPLE_ACCESS` (`RankingPeopleAccess`), `READING_RANKING_STATISTICS` (`ReadingRankingStatistics`), `CATALOG_RANKING_ACCESS` (`CatalogRankingAccess`). |
| `reader-access.ts` | `PublicReaderWork`, `PUBLIC_READER_ACCESS` (`PublicReaderAccess`). |
| `work-deletion.ts` | `Retirement`, `WORK_DELETION_MEDIA` (`WorkDeletionMedia`). |
