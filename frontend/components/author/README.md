# `frontend/components/author`

Author Studio workspace state, novel/chapter CRUD views, and legacy local-novel reader adapters.

## State & Studio Shell

| File | Key Exports | Purpose |
| --- | --- | --- |
| `author-store.tsx` | `AuthorProvider`, `useAuthor`, `ownedWorkToManuscript`, `chapterSummaryToChapter`, `chapterDraftToChapter`, `publishedChapters`, `isPublic`, `asBook`, `ownedBook`, `readCover`, `validateBook`, `validateChapter`, `validateGenres`, `warningText`, `validCover`, `Chapter`, `Manuscript`, `AuthorData` | Manages author access, owned works, taxonomies, and adapters between backend API models (`@/features/author`, `@/features/chapters`) and UI manuscript types |
| `studio.tsx` | `AuthorLayout`, `AuthorLibrary`, `RelativeTime`, `Status`, `NovelPreview`, `WarningPicker`, `GenrePicker`, `Steps`, `Conditions`, `useAuthorTask`, `LockedNovel` | Studio layout shell, onboarding consent screen, shared pickers/step indicators, and re-exports |
| `author-library.tsx` | `AuthorLibrary` | Searchable, filterable, paginated list of owned novels with multi-select deletion |
| `relative-time.tsx` | `RelativeTime` | Formats relative update timestamps cleanly across hydration boundaries |

## Novel & Chapter Workflows

| File | Key Exports | Purpose |
| --- | --- | --- |
| `create-novel.tsx` | `CreateNovel` | Three-step novel creation wizard (`Information` → `Content` → `Publication`) with cover validation/upload |
| `manage-novel.tsx` | `ManageNovel` | Tabbed novel management controller coordinating chapters, details, status, visibility, and deletion |
| `manage-chapters-tab.tsx` | `ManageChaptersTab` | Chapter listing, filtering, ZIP archive import, and bulk publish/schedule actions |
| `manage-details-tab.tsx` | `ManageDetailsTab` | Edit novel metadata, cover image, language, content warnings, and genres |
| `manage-novel-dialogs.tsx` | `ManageNovelDialogs` | Confirmation dialogs for publication status changes, visibility toggles, and exact-title novel deletion |
| `cover-lightbox.tsx` | `CoverLightbox` | Enlarged cover preview dialog |
| `chapter-editor.tsx` | `ChapterEditor` | Draft/published/scheduled chapter editor with validation, guidelines acceptance, and save/publish/schedule flows |
| `chapter-editor-header.tsx` | `ChapterEditorHeader` | Editor breadcrumb, step status, and preview navigation bar |
| `chapter-publication-fields.tsx` | `ChapterPublicationFields` | Schedule timestamp, guideline acknowledgment, and publication action controls |
| `chapter-preview.tsx` | `ChapterPreview` | Preview wrapper rendering unpublished/draft chapter content in `ReaderView` |
| `preview-scenarios.tsx` | `OwnedNovelPreview`, `NovelStatistics` | Owner novel detail preview and manuscript/chapter count statistics view |
| `local-novel.tsx` | `LocalNovel` | Fallback renderer for legacy `local-<uuid>` novel detail, reader, and review URLs |
