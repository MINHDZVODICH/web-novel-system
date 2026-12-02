# `frontend/app/admin`

App Router routes, layout guard, and stylesheets for the administrator dashboard (`/admin/*`).

## Layout & Styles

| File | Purpose |
| --- | --- |
| `layout.tsx` | `AdminLayout` wrapping child routes in `AdminGate` (`@/components/admin/admin-gate`) and loading admin CSS |
| `management.css` | Shared styles for admin tabs, panels, feedback/contact split views, and policy editor |
| `users/users.css` | Styles for the admin sidebar, stat cards, filters, user table, and pagination |

## Routes

| Route | Component | Purpose |
| --- | --- | --- |
| `/admin/users` (`users/page.tsx`) | `AdminUsersView` | User directory search, filtering, role/status management, and deletion |
| `/admin/feedback` (`feedback/page.tsx`) | `AdminFeedbackView` | Feedback review queue and internal moderation notes |
| `/admin/contact` (`contact/page.tsx`) | `AdminContactView` | Contact form inbox and status/note updates |
| `/admin/policy` (`policy/page.tsx`) | `AdminPolicyView` | Community rules and privacy policy viewer/editor |
| `/admin/config` (`config/page.tsx`) | `AdminConfigView` | OpenCode AI engine lifecycle, provider connections, and active model selection |
