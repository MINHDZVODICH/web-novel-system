# Catalog Tests (`backend/test/catalog`)

Integration tests for novel/comic creation, metadata updates, visibility and publication status, deletion, discovery/home feeds, author follow eligibility, and work statistics.

## Key Test Files

- `admin-work-actions.test.ts` — Admin hide/delete actions on foreign locked works via explicit admin routes only.
- `author-follow-eligibility.test.ts` — Consistency between public author `canFollow` privacy state and the follow endpoint.
- `create-novel.test.ts` — Idempotent work creation (`Idempotency-Key`), 50-draft serialization cap, warning-floor rating elevation, taxonomy/cover rollback, write-ban enforcement, UTF-16 bounds, and expired receipt/signer-failure behavior.
- `deletion.test.ts` — Permanent single and atomic batch work deletion (`novel` and `comic`), shared cover retention, and transactional rollback on DB errors.
- `deletion-races.test.ts` — Preventing scheduled publication after hard delete and cleaning up Comic ZIP objects written during deletion races.
- `discovery.test.ts` — Public discovery query validation, literal search escaping, eligible activity/rating ordering, array filters, tags, and deterministic tie-breaking.
- `discovery-privacy.test.ts` — Public whitelist visibility and post-cover-signing revalidation across discovery endpoints.
- `home.test.ts` — `GET /api/v1/home` shelf metric boundaries (excluding current UTC minute on trending, 7-day lower edge) without demo fallbacks.
- `metadata-preview.test.ts` — Owner published-chapter preview summaries excluding draft bodies and reader metrics.
- `novel-only-restrictions.test.ts` — Novel-only catalog query enforcement and retired chapter-pages policy endpoint checks.
- `owned-works.test.ts` — Owner work listing filters/sorting, banned-owner read preservation, literal wildcard search consistency, and `503` propagation on DB failure.
- `privacy.test.ts` — Draft invisibility on public/foreign routes and live visibility checks on linked cover access.
- `publication-status.test.ts` — `releasing`/`hiatus`/`completed` transitions, published-chapter/author-access prerequisites, and scheduled revision rules while `completed`.
- `review-fixes.test.ts` — Public search total/author count revalidation after signing and distinguishing signing vs DB errors.
- `story-format.test.ts` — Immutable `medium`/`type` (`novel` vs `comic` types) and idempotent payload hashing.
- `visibility.test.ts` — Public/hidden transitions, draft/private restrictions, and work/chapter/media visibility enforcement.
- `work-cover-update.test.ts` — Atomic cover replacement rollback, shared old-cover preservation, and signer-error tolerance.
- `work-details.test.ts` — Atomic metadata `PATCH` updates without publishing chapter drafts (`novel` and `comic`).
- `work-language.test.ts` — Work language persistence and public discovery filtering.
- `work-statistics.test.ts` — Empty/saved/scheduled/ZIP-autosaved work statistics across novel UTF-16 bodies and comic slots/ready transitions.
- `work-statistics-access.test.ts` — Private statistics HTTP contract, access matrix, expired-session/deleted-story rejection, and log redaction.

## Prerequisites & Running

Requires an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `createHttpHarness` and catalog/media fixtures (`FakeArchiveStorage` for ZIP-related tests).

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only catalog tests
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/catalog/*.test.ts
```
