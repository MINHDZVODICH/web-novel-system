# Community Discussions & Reports (`src/features/community`)

Work- and chapter-scoped community discussions (comments, reviews, 1-level replies), post voting, saved posts, and content reporting. Standalone boards, global feeds, wall posts, and DMs are excluded from scope.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `community.module.ts` | `CommunityModule` | Registers `CommunityController` and exports `CommunityService` and `ReportsService`. |
| `community.controller.ts` | `CommunityController`: `GET /posts`, `GET /posts/:postId`, `POST /posts`, `PATCH /posts/:postId`, `DELETE /posts/:postId`, `PUT /posts/:postId/vote`, `DELETE /posts/:postId/vote`, `GET /me/saved-posts`, `PUT /me/saved-posts/:postId`, `DELETE /me/saved-posts/:postId`, `POST /reports` | Exposes public/optional-auth reads (`GET /posts*`) and `SessionGuard`-protected post mutations, voting, saved-post management, and report submission. |
| `community.service.ts` | `CommunityService` | Enforces work/chapter target visibility via `publicEligibility` and `postVisibilityWhere`, 1-level reply depth, fail-closed attachment checks, author PATCH/DELETE, up/down voting, and saved posts. |
| `reports.service.ts` | `ReportsService` | Validates `post \| list \| user \| work` targets, prevents self-reporting, creates `ContentReport` rows, and writes `report.create` audit logs. |
| `post-visibility.ts` | `postVisibilityWhere`, `replyCountSql` | SQL predicates filtering visible posts by active author, block lists, and public work eligibility. |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
