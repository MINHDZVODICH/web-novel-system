# Support & Moderation Triage (`src/features/support`)

Public/authenticated contact-us submissions and admin review workflows for contact messages and user feedback posts.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `support.module.ts` | `SupportModule` | Registers `SupportController` and exports `SupportService`. |
| `support.controller.ts` | `SupportController` (`@Controller()`): `POST /contact-messages`, `GET /admin/contact-messages`, `PATCH /admin/contact-messages/:messageId`, `GET /admin/feedback`, `PATCH /admin/feedback/:postId` | Allows optional-auth contact message creation and `SessionGuard` + admin-checked triage of contact inbox and feedback reviews. |
| `support.service.ts` | `SupportService` | Strips HTML tags from contact inputs, rate-limits submissions (3 per 15 minutes per email/user), verifies admin access via `ADMIN_WORK_ACCESS`, and updates `ContactMessage` / `FeedbackReview` status/notes with optimistic `expectedVersion`. |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
