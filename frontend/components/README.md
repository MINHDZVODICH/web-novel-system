# `frontend/components`

React UI components, client state providers, and domain-grouped view modules.

## Top-Level Shared Components

| File | Key Exports | Role |
| --- | --- | --- |
| `site-shell.tsx` | `SiteShell`, `Logo` | Global provider stack (`SessionProvider`, `AuthorProvider`, `MemberProvider`, `ThemeLoader`, `PreferencesProvider`), sticky header, search/menu/account/notification dialogs, footer, mobile bottom nav, and `StoryAdvisor` mount (hidden on auth and reader routes) |
| `preferences.tsx` | `PreferencesProvider`, `usePreferences`, `useSectionPresentation`, `sectionNames`, `contentTypes`, `DiscoveryPreferences` | Client discovery preferences (medium, content ratings, excluded genres/tags, hidden/ordered shelves) and guest bookmark storage |
| `dialog.tsx` | `Dialog` | Accessible `<dialog>` wrapper handling `showModal()`/`show()`, backdrop click, and `Escape` close |
| `auth-view.tsx` | `AuthView` | Login and signup split-screen pages (`/login`, `/signup`) with form validation, Google OAuth link, and session login |
| `bookmarks-view.tsx` | `BookmarksView` | Device-local bookmark list view for guests using `usePreferences` and `useAvailableNovels` |
| `policy-content.tsx` | `PolicyContent` | Renders structured `PolicyBlock[]` headings, paragraphs, and list items |
| `shelves.tsx` | `SeriesCard`, `Shelf`, `GeneralChat`, `SignupBanner`, `ListCard`, `ListShelf` | Catalog shelf grids, period filter menus, reading list shelves, and guest signup banner |

## Component Subdirectories

- [`admin/`](./admin/README.md) — Admin route gate, sidebar, and management views (`/admin/*`)
- [`auth/`](./auth/README.md) — Password reset request and confirmation UI
- [`author/`](./author/README.md) — Author Studio state provider, creation wizard, management tabs, and chapter editor
- [`member/`](./member/README.md) — Authenticated member shell, profile routing, account menu, server/local bookmarks, history, and customization settings
- [`public/`](./public/README.md) — Public catalog search, novel/comic detail pages, chapter reader, translation/TTS, leaderboards, Story Advisor, and informational forms
