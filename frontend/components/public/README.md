# `frontend/components/public`

Public-facing catalog, detail, reader, AI Story Advisor, ranking, profile, and informational views.

## Catalog, Detail & Discovery

| File | Key Exports | Purpose |
| --- | --- | --- |
| `novel-home.tsx` | `NovelHome` | Home and `/novels` page loading `/home?medium=novel` shelves and `SignupBanner` |
| `catalog-search.tsx` | `SearchView` | Advanced catalog search (`/search`) with keyword, genre, tag, language, status, year, min-chapter, and sort filters backed by `searchPublicWorks` |
| `book-page.tsx` | `BookPage` | Server component resolving work detail, chapter list, and "Discover more" shelf |
| `book-detail.tsx` | `BookDetails` | Main novel/comic detail layout (cover, metadata, synopsis, tabs, chapters, discussion) |
| `book-aside-actions.tsx` | `BookAsideActions` | Detail sidebar reading/bookmark/list actions |
| `book-chapters-section.tsx` | `BookChaptersSection`, `BookChapterItem` | Chapter list toolbar, ordering, read-state filtering, and chapter rows |
| `book-discussion-section.tsx` | `BookDiscussionSection`, `BookReviewItem` | Reviews and comments tab integration on work detail pages |
| `work-library-actions.tsx` | `WorkLibraryActions`, `useWorkInteraction`, `WorkInteraction` | Authenticated server bookmark status and rating mutations on work pages |
| `content-preferences.tsx` | `ContentPreferences` | Dialog controls for medium and discovery content ratings |
| `filter-picker.tsx` | `FilterPicker` | Reusable multi/single-select dropdown filter component |
| `lists.tsx` | `PublicListCard`, `PublicLists`, `ListDetailView` | Public reading list index and detail views |
| `share-button.tsx` | `ShareButton` | Copy-link share button with status feedback |

## Reader & AI Translation

| File | Key Exports | Purpose |
| --- | --- | --- |
| `reader-page.tsx` | `ReaderPage` | Server component fetching chapter text/pages and rendering `ReaderView` |
| `reader.tsx` | `ReaderView`, `ReaderSettings`, `defaults`, `parseSettings` | Novel/comic reader with keyboard shortcuts, progress tracking, auto-scroll, browser TTS, AI chapter translation, and comments |
| `reader-types.ts` | `ReaderSettings`, `defaults`, `parseSettings`, `contrastRatio`, `readableTextColor` | Reader setting defaults, serialization, and WCAG contrast helpers |
| `reader-controls.tsx` | `Range`, `Switch` | Accessible range slider and switch controls for reader settings |
| `reader-nav.tsx` | `ChapterNav` | Previous/next chapter navigation bar |
| `reader-rail.tsx` | `ReaderRail` | Side/floating reader action rail (chapters, settings, comments, scroll-to-top) |
| `reader-chapters-dialog.tsx` | `ReaderChaptersDialog`, `ChapterChoice` | Modal chapter picker inside the reader |
| `reader-settings-dialog.tsx` | `ReaderSettingsDialog` | Typography, colors, layout width, TTS voice/volume, and translation language modal |
| `use-reader-translation.ts` | `useReaderTranslation`, `Translation` | Client hook driving single-prompt streaming chapter translation via OpenCode |

## AI Story Advisor

| File | Key Exports | Purpose |
| --- | --- | --- |
| `story-advisor.tsx` | `StoryAdvisor`, `isStoryAdvisorRouteAllowed` | Floating `Find a story` chat launcher and drawer suppressed on reader, auth, profile, author, and admin routes |
| `story-advisor-card.tsx` | `StoryAdvisorCard`, `StoryAdvisorCardProps` | Recommendation result card displaying verified novel metadata and match reasons |
| `use-story-advisor.ts` | `useStoryAdvisor`, `saveStoryAdvisorSession`, `loadStoryAdvisorSession`, `clearStoryAdvisorSession`, `getAdvisorStorageKey`, `AdvisorUIMessage`, `AdvisorPhase`, `StoredAdvisorState`, `AdvisorHistoryEntry` | Hook and browser storage persistence for multi-turn Story Advisor conversations and history |

## People, Leaderboards, Discussion & Forms

| File | Key Exports | Purpose |
| --- | --- | --- |
| `leaderboard.tsx` | `LeaderboardView` | Server-backed rankings (`Top reads`, `Top authors`, `Featured series`) via `fetchRankings` |
| `people.tsx` | `LeaderboardView`, `ProfileView`, `ConnectionView`, `UserWorks` | Public user profiles, profile edit/media upload, followers/following lists, and author/user work grids |
| `author-profile.tsx` | `AuthorProfile` | Snapshot-backed author summary card |
| `profile-social-actions.tsx` | `ProfileSocialActions`, `findSocialUser` | Follow/unfollow and block/unblock actions for directory profiles |
| `profile-statistics.tsx` | `ProfileStatistics` | Profile reading stats summary grid |
| `public-discussion.tsx` | `PublicDiscussion` | Live backend comment/review threads, replies, votes, and editing |
| `discussion-sort.tsx` | `DiscussionSort` | Sort picker for discussion threads |
| `review-card.tsx` | `ReviewCard` | Review summary/detail card |
| `post-page.tsx` | `ReviewPage` | Standalone `/[novels|series]/[slug]/reviews/[id]` view |
| `personal.tsx` | `ContinueReadingView` | Guest device-local reading history view |
| `forms.tsx` | `ContactView`, `ResetPasswordView`, `RequestView` | Contact form (local inbox), request-a-series catalog search, and legacy reset preview view |
| `info-page.tsx` | `InfoPage` | Renders `/rules` and `/privacy` from `readPolicy` with live storage sync |
| `common.tsx` | `Avatar`, `PersonName`, `Badges`, `RichText`, `LoginAction`, `VoteActions`, `Comments`, `Tabs` | Shared public primitives (avatars, styled usernames, rich-text nodes, comment trees, tabs) |
