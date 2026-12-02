# `frontend/app`

Next.js App Router entry point, global/feature stylesheets, page routes, and Route Handlers.

## Root Entry & Global Styles

| File | Purpose |
| --- | --- |
| `layout.tsx` | `RootLayout` (`NovelVerse` metadata), pre-interactive `themeBootstrap` + `readerBootstrap` script, and `SiteShell` wrapper |
| `page.tsx` | Root `/` route rendering `NovelHome` |
| `not-found.tsx` | App-level 404 fallback page |
| `theme.css` | Light/dark theme CSS custom properties and contrast fallback tokens |
| `globals.css` | Base `@font-face` (`Inter`), typography, header/footer, shelf, card, detail, and auth layout styles |
| `public.css` | Styles for extended public views (search, reader, discussion, Story Advisor, leaderboard, forms) |
| `member.css` | Styles for member layouts, sidebars, account dropdown, customization cards, and library tables |
| `name-fonts.css` | `@font-face` declarations for 16 profile display fonts served from `/assets/name-fonts/` |

## Active Route Tree

- **Catalog & discovery:** `/` (`page.tsx`), `/novels` (`novels/page.tsx`), `/search` (`search/page.tsx`), `/most-bookmarked` (redirects to `/search?sort=most_bookmarked`), `/[section]` (`trending`, `popular`, `top-rated`, `bingeable`, `recently-updated`, `recently-added` redirect to `/search?sort=...`).
- **Novels & comics:**
  - `/novels/[slug]`, `/novels/[slug]/[chapter]`, `/novels/[slug]/reviews/[id]` — renders `BookPage`, `ReaderPage`, and `ReviewPage`, with `LocalNovel` fallback when `isLegacyLocalNovelId(slug)` matches.
  - `/series/[slug]`, `/series/[slug]/[chapter]`, `/series/[slug]/reviews/[id]`, and `series/[slug]/not-found.tsx` — comic detail, reader, and review views.
- **Authors, profiles & community discovery:**
  - `/authors/[slug]` — resolves `AuthorProfile` or falls back to owner `PublicUser` works via `UserWorks`.
  - `/lists` and `/lists/[slug]` — `PublicLists`, `ListDetailView`, and `LocalListDetail` for `local-<id>` slugs.
  - `/leaderboard` — `LeaderboardView`.
  - `/u/[username]` and `/u/[username]/[collection]` (`lists`, `works`, `followers`, `following`) — `ProfileRoute` and `ProfileCollectionRoute`.
- **Member & reader account:**
  - `/continue-reading` — `ServerHistory` with `ContinueReadingView` guest fallback.
  - `/notifications` — `MemberArea` + `Notifications`.
  - `/profile` (redirects to `/profile/customization`), `/profile/bookmarks` (`ServerBookmarks`), and `/profile/[...segments]` (`MemberPage` for `bookmarks`, `lists`, `saved-lists`, `history`, `customization`, `connections`, `devices`, `early-access`, `badges`, `blocked-users`, `comments`, `posts`, `saved-posts`, plus `lists/<id>`, `bookmarks/import`, and `/profile/reviews` → `/profile/posts` redirect).
- **Auth & info forms:** `/login`, `/signup`, `/login/reset`, `/login/reset-confirm`, `/contact`, `/request`, `/rules`, `/privacy`.
- **Protected sections:** `admin/` ([`app/admin/README.md`](./admin/README.md)) and `author/` ([`app/author/README.md`](./author/README.md)).

## Route Handlers

- `assets/[...file]/route.ts` — `GET`/`HEAD` static asset handler serving files under `../storage/public/assets` (`.jpg`, `.jpeg`, `.png`, `.svg`, `.txt`, `.webp`, `.woff2`, `.zip`) with path traversal validation.
- `opencode/active-model/route.ts` — `GET`/`PUT` endpoint reading and updating the active OpenCode model configuration (admin-authenticated for `PUT`).
- `opencode/[...path]/route.ts` — `GET`/`POST`/`PUT`/`DELETE`/`PATCH`/`OPTIONS` validated OpenCode API/SSE proxy with public AI rate limiting and admin bearer checks for integration/credential management endpoints.

## Removed / Legacy Routes

- `chat/` and `community/` (`community/post/`, `community/[slug]/`, `community/post/[id]/`) are empty legacy directories containing no `page.tsx` files and return 404.
- `messages/page.tsx` and `messages/clubs/page.tsx` explicitly call `notFound()`.
