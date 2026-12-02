# Contract Tests (`backend/test/contracts`)

OpenAPI schema validation and modular-monolith dependency-boundary tests. No database, Docker container, or AWS credentials are required.

## Key Test Files

- `dependency-boundaries.test.ts` — Static import scan ensuring `src/features/*` modules do not import sibling features directly except via `src/shared/*` ports.
- `library.test.ts` — OpenAPI schema checks for versioned `ReaderRatingInput` (`1–10` in `0.1` steps or `null`, strict `additionalProperties`).
- `media-policy-enforcement.test.ts` — OpenAPI `UploadInput` schema checks permitting `cover` and rejecting retired `chapter_page`.
- `uc31.test.ts` — OpenAPI `WorkCreate` and UC3.1 schema checks (supported languages, genres/warnings rules, UTF-16 bounds, author-terms acceptance, two-level content classification, comic types).
- `uc32.test.ts` — OpenAPI schema/security checks for `/me/preferences/publication-status-warnings`.
- `uc33-uc35.test.ts` — OpenAPI `VisibilityInput`, `WorkDeletionBatchInput`, `WorkPatch`, and `Idempotency-Key` header requirements.
- `uc34.test.ts` — OpenAPI `ChapterCreate`, chapter save/publication/schedule schemas, and chapter error envelope `$ref` resolution.
- `uc61.test.ts` — OpenAPI strict `PublicDiscoveryWork` and `PublicHome` (5 shelves, max 12 items) contracts.
- `uc62.test.ts` — OpenAPI `ReadingTicket`, `ReadingTicketInput`, and `ReadingEventInput` schemas plus `429 Retry-After` header contract.
- `uc67.test.ts` — OpenAPI `/rankings/{readers,authors,works}` `Member` access, `snapshot` parameter, string scores, and `last_month` period enum.
- `uc122.test.ts` — OpenAPI `/me/settings` `SettingsPatch`/`UserSettings` contract confirming `reader` settings stay client-local while `appearance`, `privacy`, `notifications`, and `discovery` remain versioned server groups.
- `uc133.test.ts` — OpenAPI `PolicyDocument` schema rejecting blank/extra fields, invalid timestamps/versions, and invalid initial blocks.
- `uc142.test.ts` — OpenAPI `WorkStatistics` schema and `GET /works/{workId}/statistics` (`Cache-Control: no-store`, response codes, examples).

## Running

From `backend/`:

```bash
npm run test:contracts
```

(`npm run test:contracts` executes `tsx --test test/contracts/*.test.ts`.)
