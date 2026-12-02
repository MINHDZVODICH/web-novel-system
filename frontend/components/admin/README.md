# `frontend/components/admin`

Client views and guards powering the `/admin/*` management routes.

| File | Key Exports | Purpose |
| --- | --- | --- |
| `admin-gate.tsx` | `AdminGate` | Checks `useSession()` state; redirects guests to `/login?next=...`, renders retry UI on `unavailable`, and enforces `user.role === "admin"` |
| `admin-sidebar.tsx` | `AdminSidebar` | Navigation sidebar linking `Users`, `Feedback`, `Contact`, `Policy`, `Config`, and `Back to reading` |
| `users-view.tsx` | `AdminUsersView`, `AdminUserItem` | Paginated user directory with search, role/status filters, sorting, role/lock updates, and account deletion |
| `feedback-view.tsx` | `AdminFeedbackView`, `AdminFeedbackItem` | Feedback review inbox using `readAdminFeedback` and `saveAdminFeedbackReview` with optimistic version conflict handling |
| `contact-view.tsx` | `AdminContactView`, `ContactItem` | Contact message inbox backed by `/admin/contact-messages` with status transitions and internal notes |
| `policy-view.tsx` | `AdminPolicyView` | Views, edits, saves, and restores `rules` and `privacy` policy documents via `/admin/policies/*` |
| `config-view.tsx` | `AdminConfigView` | OpenCode AI engine control panel (start/stop engine, pairing/cloud mode, active model selection) |
| `provider-connection.tsx` | `ProviderConnection` | OpenCode provider integration panel supporting API key submission, OAuth sign-in polling, and credential removal |
| `review-status.tsx` | `ReviewStatusBadge` | Renders formatted status pills (`New`, `In Progress`, `Dismissed`, `Resolved`) |
