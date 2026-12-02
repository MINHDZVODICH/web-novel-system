# `frontend/components/member`

Authenticated member shell, profile routes, account dropdown, reading tools, and customization views.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `member-provider.tsx` | `MemberProvider`, `useMember`, `useLocalProfile`, `statuses`, `notificationNames`, `visibilityNames`, `memberLinks`, `sampleNotifications`, `initialMember`, `safeMedia`, `memberStorageKey`, `asComment`, `demoFollowers`, `readImage`, `BookmarkStatus`, `MemberList`, `MemberPost`, `MemberNotification`, `MemberState`, `LocalProfile` | Per-account browser storage context (`chikari-member:*`) for bookmarks, custom lists, reading preferences, notifications, and member social state |
| `member-shell.tsx` | `MemberGate`, `MemberSidebar`, `MemberArea` | Route guard redirecting unauthenticated users to `/login` (with guest fallback on `/profile/bookmarks`) and member sidebar navigation |
| `account-menu.tsx` | `AccountMenu`, `AccountMenuProps` | Account dropdown menu inside the site header dialog (links to Author Studio, profile, customization, admin dashboard, password change, and sign out) |
| `change-password-dialog.tsx` | `ChangePasswordDialog` | Modal dialog calling password-change endpoints with current/new password validation |
| `server-bookmarks.tsx` | `ServerBookmarks` | Server-backed `/profile/bookmarks` library (`GET /api/v1/me/bookmarks`) with search, status filter, poster/list toggle, and pagination |
| `server-history.tsx` | `ServerHistory` | Server-backed reading history (`/continue-reading`, `/profile/history`) with search, sort, single-entry undo removal, and clear actions |
| `library.tsx` | `BookmarkMenu`, `RateBook`, `AddToList`, `useMemberCatalog`, `MemberLibrary`, `BookmarkImport` | Bookmark status picker, 1–10 rating selector, custom list membership controls, and bookmark CSV/JSON/XML import/export |
| `lists.tsx` | `localReadingList`, `MemberLists`, `LocalListDetail`, `SavedLists` | Create/manage custom reading lists and view saved lists |
| `pages.tsx` | `MemberHistory`, `Notifications`, `Devices`, `Connections`, `EarlyAccess`, `BadgesPage`, `BlockedUsers`, `MemberPage` | Switchboard and screens for `/profile/[...segments]` and `/notifications` |
| `settings.tsx` | `ThemeLoader`, `ThemeSettings`, `Customization` | Site theme presets, light/dark mode, contrast slider, profile name style/gradient/font/avatar shape controls, and visibility toggles |
| `actions.tsx` | `MemberVote`, `SaveAction`, `ReportAction`, `Composer`, `Attachment` | Local upvote/downvote, save, report, and rich comment/review composer controls |
| `posts.tsx` | `localPostHref`, `PostControls`, `LocalPostRoute`, `MemberProfileActivity`, `MemberCollections` | Renders and manages user comments, posts, reviews, and saved posts |
| `profile-route.tsx` | `ProfileRoute`, `ProfileCollectionRoute` | Resolves `/u/[username]` and `/u/[username]/[collection]` against backend `/profiles/*` or `/admin/users/by-username/*` with legacy local/snapshot fallbacks |
| `messages.tsx` | `MessagesIndex` | Legacy local messages/clubs UI component (currently unused by `/messages` routes, which return 404) |
