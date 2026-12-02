# Users, Profiles, Social & Admin (`src/features/users`)

Authenticated account self-service (`/me`), user profiles/settings/passwords, author access onboarding, status-warning preferences, follow/block social graph, and admin user administration. Also includes empty placeholder subdir `mappers/` (`.gitkeep`-only).

## Controllers & Routes

| File | Controller & Prefix | Endpoints |
| --- | --- | --- |
| `me.controller.ts` | `MeController` (`me`, `SessionGuard`) | `GET /me`, `PATCH /me`, `PATCH /me/password`, `GET /me/settings`, `PATCH /me/settings` |
| `social.controller.ts` | `SocialController` (`@Controller()`) | `GET /profiles/:username`, `GET /users/:userId/followers`, `GET /users/:userId/following`, `GET /me/follows`, `PUT /me/follows/:userId`, `DELETE /me/follows/:userId`, `GET /me/blocks`, `PUT /me/blocks/:userId`, `DELETE /me/blocks/:userId` |
| `author-access.controller.ts` | `AuthorAccessController` (`me/author-access`, `SessionGuard`) | `POST /me/author-access` (accepts current `author-terms` revision) |
| `status-warning-preferences.controller.ts` | `StatusWarningPreferencesController` (`me/preferences/publication-status-warnings`, `SessionGuard`) | `GET`, `PUT :status` (`completed` / `hiatus` warning dismissal) |
| `admin-users.controller.ts` | `AdminUsersController` (`admin/users`, `AdminGuard`) | `GET /admin/users`, `GET /admin/users/by-username/:username`, `PATCH /admin/users/:userId/status`, `PATCH /admin/users/:userId/role`, `DELETE /admin/users/:userId` |

## Services, Cross-Module Gates & DTOs

- **Module:** `users.module.ts` (`UsersModule`, `@Global()`, exports `RANKING_PEOPLE_ACCESS`, `ADMIN_WORK_ACCESS`, `UsersService`, `SCHEDULED_AUTHOR_ACCESS`, `IDENTITY_READER`, `AUTHOR_READ_ACCESS`, `AUTHOR_WRITE_ACCESS`).
- **Core services & repositories:** `users.service.ts` (`UsersService` implementing `IDENTITY_READER`), `user-profile.service.ts` (`UserProfileService`), `user-settings.service.ts` (`UserSettingsService`), `social.service.ts` (`SocialService`), `admin-users.service.ts` (`AdminUsersService`), `author-access.service.ts` (`AuthorAccessService` implementing `AUTHOR_READ_ACCESS` & `AUTHOR_WRITE_ACCESS`), `author-access.repository.ts` (`AuthorAccessRepository`), `status-warning-preferences.service.ts` (`StatusWarningPreferencesService`).
- **Cross-module adapters:** `admin-work-access.ts` (`AdminWorkGate`), `scheduled-author-access.ts` (`ScheduledAuthorGate`), `ranking-people-access.ts` (`UsersRankingPeopleAccess`).
- **Validation:** `users.dto.ts` (`customizationSchema`, `parseProfilePatch`, `parsePasswordInput`, `parseSettingsPatch`, `parseEmptyBody`, `parsePageQuery`, `parseAdminUsersQuery`, `parseUpdateUserStatus`).
