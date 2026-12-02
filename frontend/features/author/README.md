# `frontend/features/author`

Backend API client functions and TypeScript domain models for Author Studio work management.

| File | Key Exports |
| --- | --- |
| `api.ts` | `getAuthorTerms`, `enableAuthorAccess`, `getTaxonomies`, `getOwnedWorks`, `getOwnedNovel`, `createNovel`, `updateWorkDetails`, `updateWorkStatus`, `updateWorkVisibility`, `deleteWork`, `deleteSelectedWorks`, `getWorkStatistics`, `getStatusWarningPreferences`, `setStatusWarningPreference` |
| `models.ts` | `WORK_LANGUAGES`, `WorkLanguage`, `ContentRating`, `StoryMedium`, `StoryType`, `Taxonomy`, `PolicyBlock`, `PolicyDocument`, `AuthorRestriction`, `AuthorCapabilities`, `AuthUser`, `OwnedWork`, `CreateNovelInput`, `CreateNovelResult`, `UpdateWorkDetailsInput`, `WorkStatistics` |

All requests go through `apiRequest` (`@/shared/api/client`), using `Idempotency-Key` headers on creation/deletion mutations and `expectedVersion` for optimistic concurrency control.
