# `frontend/app/author`

App Router routes, layout guard, and studio stylesheet for Author Studio (`/author/*`).

## Layout & Styles

| File | Purpose |
| --- | --- |
| `layout.tsx` | `AuthorLayout` (`@/components/author/studio`) with page title `"My novels"` and studio CSS |
| `studio.css` | Styles for the Author Studio shell, creation wizard, novel management tabs, chapter editor, and preview views |

## Routes

| Route | Handler / Component | Purpose |
| --- | --- | --- |
| `/author` (`page.tsx`) | `AuthorLibrary` | Author onboarding gate and owned novel library |
| `/author/write` (`[...segments]/page.tsx`) | `redirect("/author")` | Redirects bare write route back to `/author` |
| `/author/new` (`[...segments]/page.tsx`) | `CreateNovel` | Multi-step novel creation flow (supports `?draft=` query param) |
| `/author/works/[id]` (`[...segments]/page.tsx`) | `ManageNovel` | Novel details, genres, chapters, status, visibility, and deletion management |
| `/author/works/[id]/stats` (`[...segments]/page.tsx`) | `NovelStatistics` | Manuscript and chapter count statistics |
| `/author/works/[id]/novel-preview` (`[...segments]/page.tsx`) | `OwnedNovelPreview` | Owner preview of the novel detail page |
| `/author/works/[id]/preview` (`[...segments]/page.tsx`) | `ChapterPreview` | Token-based or draft chapter preview |
| `/author/works/[id]/write` (`[...segments]/page.tsx`) | `ChapterEditor` | Create a new chapter draft |
| `/author/works/[id]/write/[chapterId]` (`[...segments]/page.tsx`) | `ChapterEditor` | Edit an existing saved chapter |

`[...segments]/page.tsx` validates `[id]` against UUID or `local-<hex>` patterns and returns `notFound()` for unrecognized segments.
