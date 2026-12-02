# `frontend/lib`

Shared client/server TypeScript utilities, domain helpers, OpenCode AI integrations, and static snapshot accessors.

## Account, Catalog & Content Utilities

| File | Key Exports / Role |
| --- | --- |
| `local-account.ts` | `PASSWORD_MIN`, `PASSWORD_MAX`, `validatePassword`, `LocalAccount`, `accountId`, `readAccount`, `useLocalAccount`, `accountStorageKey`, `localUsername`, `findLocalAccount`, `readCredentials`, `listLocalAccounts`, `signOutLocal` — bridges components to `sessionClient` |
| `public-data.ts` | Types (`Medium`, `Book`, `RichNode`, `Person`, `Comment`, `ReadingList`, `BookDetail`, `ReaderChapter`, `PublicProfile`, `AuthorRef`), merged snapshot accessors (`library`, `details`, `people`, `readingLists`, `leaderboards`, `readerChapters`), and helpers (`findBook`, `findList`, `findAuthor`, `bookPath`, `bookKey`, `visibleInDiscovery`, `isLegacyLocalNovelId`) |
| `catalog.ts` | `Series`, `ShelfData`, `ListData`, `sections`, `listSections`, `chat`, `periodRankings`, `allSeries`, `browseLinks`, `moreLinks` |
| `leaderboard.ts` | `boards`, `periods`, `BoardId`, `PeriodId`, `BoardRow` |
| `history.ts` | `ReadingProgress`, `ReadingHistorySnapshot`, `readHistory`, `saveProgress`, `restoreReadingHistory`, `useReadingHistory`, `useSavedIds` |
| `local-ratings.ts` | `useLocalRatings` — aggregates local member ratings for `novel:local-*` works |
| `member-import.ts` | `ImportBookmark`, `parseCsv`, `parseBookmarkImport`, `readImportFile`, `exportBookmarks` (JSON/CSV/XML/gzip) |
| `chapter-import.ts` | `readChapterArchive` — validates and extracts `.docx`/`.txt`/`.md` chapters from ZIP uploads using `fflate` |
| `chapter-label.ts` | `chapterTitle` — normalizes `"Chapter N · Title"` display strings |
| `chapter-versions.ts` | `ChapterContent`, `PublishedVersion`, `ScheduledVersion`, `chapterContent`, `sameContent`, `savedChapterState`, `validVersion` |
| `author-related.ts` | `commitAuthorData` — retained no-op stub (cross-domain relations are now server-authoritative) |

## Theme, Styling & Navigation Tokens

| File | Key Exports / Role |
| --- | --- |
| `theme.ts` | `themePresets`, `SiteTheme`, `defaultTheme`, `themeStorageKey`, `siteContrast`, `readTheme`, `darkPalette`, `lightPalette`, `applySiteTheme`, `isDarkColor`, `themeBootstrap`, `readerBootstrap` |
| `profile-style.ts` | `NameStyleSource`, `nameFontFamily`, `personNameStyle`, `customButtonStyle` |
| `hci-tokens.ts` | `NAV_CHUNKS`, `ACCOUNT_MENU_SECTIONS`, `MEMBER_SIDEBAR_SECTIONS`, `isMemberRouteCurrent`, `isRouteCurrent`, `READER_SHORTCUTS` |

## Admin, Policy & Contact Helpers

| File | Key Exports / Role |
| --- | --- |
| `review-status.ts` | `reviewStatuses`, `ReviewStatus` (`new`, `in_progress`, `dismissed`, `resolved`) |
| `admin-feedback.ts` | `feedbackStatuses`, `FeedbackStatus`, `FeedbackReview`, `FeedbackItem`, `readAdminFeedback`, `saveAdminFeedbackReview` |
| `contact.ts` | `contactStorageKey`, `contactStatuses`, `ContactStatus`, `ContactSubmission`, `ContactMessage`, `readContacts`, `submitContact`, `updateContactReview` |
| `policy.ts` | `PolicyKind`, `PolicyBlock`, `defaultPolicies`, `policyLabels`, `readPolicy`, `blocksToText`, `textToBlocks`, `savePolicy` |

## OpenCode AI, Translation & Story Advisor

| File | Key Exports / Role |
| --- | --- |
| `opencode-client.ts` | `translationModel`, `openCodeClient`, `openCodeEvents`, `fetchActiveModel`, `resolveDynamicModel`, `resolveCloudConfigModelUpdate`, `resolveOpenCodeEndpoint`, `automaticPairing`, `redeemPairingLink`, `stopEngine`, OAuth forwarder helpers |
| `opencode-proxy.ts` | Server-side `/opencode/*` proxy guards (`hasUnsafeOpenCodePath`, `isAllowedPublicOpenCodePath`, `isAdminIntegrationPath`, `isAdminCredentialDeletePath`, `verifyAdminBearer`, `checkPublicAiRateLimit`, `getOpenCodeServerToken`, `getActiveModelConfig`, `setActiveModelConfig` via AWS SSM/env) |
| `opencode-settings.ts` | `OpenCodeSettings`, `getDefaultOpenCodeUrl`, `readOpenCodeSettings`, `saveOpenCodeSettings`, `forgetOpenCodeSettings` |
| `opencode-translation.ts` | `providerAuthError`, `streamChapterTranslation` |
| `reader-translation.ts` | `languages`, `createParagraphDecoder` (NDJSON paragraph stream decoder) |
| `story-advisor.ts` | `StoryAdvisorSendOptions`, `StoryAdvisorSendResult`, `StoryAdvisorController`, `createStoryAdvisorController` |
| `story-advisor-catalog.ts` | `AdvisorNovel`, `AdvisorFilters`, `AdvisorEligibility`, `normalizeSearchText`, `buildNovelHref`, `normalizeAdvisorCatalog`, `isNegativeConstraintVerified`, `findMatchingNovelsByTitle`, `findAdvisorCandidates` |
| `story-advisor-policy.ts` | `emptyAdvisorFilters`, `resolveAdvisorTurn`, `advisorErrorMessage`, `buildAdvisorIntentPrompt` |
| `story-advisor-protocol.ts` | `AdvisorVocabulary`, `AdvisorIntentAction`, `AdvisorFilterPatch`, `AdvisorIntent`, `AdvisorEvidence`, `AdvisorRecord`, `sanitizeAdvisorText`, `parseAdvisorIntent`, `applyFilterPatch`, `createAdvisorDecoder`, `buildAdvisorContext` |
