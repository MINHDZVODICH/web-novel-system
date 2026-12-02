# Reading Lists (`src/features/lists`)

User-curated public and private reading lists, ordered list items, and saved list collections.

## Files

| File | Key Exports & Routes | Responsibility |
| --- | --- | --- |
| `lists.module.ts` | `ListsModule` | Registers `ListsController` and exports `ListsService`. |
| `lists.controller.ts` | `ListsController` (`@Controller()`): `GET /lists`, `GET /catalog/lists/:slug`, `POST /lists`, `GET /lists/:id`, `PATCH /lists/:id`, `DELETE /lists/:id`, `GET /lists/:id/items`, `PUT /lists/:id/items`, `GET /me/lists`, `GET /me/saved-lists`, `PUT /me/saved-lists/:listId`, `DELETE /me/saved-lists/:listId` | Serves public list discovery/slug lookup, optional-auth visibility for `GET /lists/:id*`, and `SessionGuard`-protected list CRUD, item ordering, and saving. |
| `lists.service.ts` | `ListsService`, `MAX_LIST_SLUG_ATTEMPTS`, `isListSlugConflict` | Handles list creation with retryable slug generation, optimistic `expectedVersion` metadata/item replacement (`workIds` validated against `publicEligibility`), soft deletion, and save counts. |
| `lists.loader.ts` | `ListsLoader`, `ListRow` | Queries public/owned/saved list rows and hydrated work items. |

## Placeholder Subdirectories

Empty `.gitkeep`-only directories reserved for future layering: `controllers/`, `dto/`, `mappers/`, `ports/`, `repositories/`, `services/`.
