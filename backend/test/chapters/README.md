# Chapters Tests (`backend/test/chapters`)

Integration and parser tests for novel/comic chapter drafts, revisions, insertion/renumbering, direct & bulk publication, scheduled publication workers, ZIP imports, permissions, and schema migrations.

## Key Test Files

- `drafts.test.ts` — Empty draft roundtrips, UTF-16/media validation, comic slot protection, HTTP body size limits, obsolete policy rejection, Unicode title normalization, and page UUID normalization.
- `import-commit.test.ts` — Direct novel/comic ZIP commit idempotency, atomic duplicate-title rollback, beyond-200 chapter imports, ban/stale-version/expiry rejection, and post-reauth reconciliation.
- `insertion.test.ts` — Atomic position shifting during chapter insertion, version concurrency, and uncapped append beyond 200 chapters.
- `migrations.test.ts` — Applying all `prisma/migrations` in isolated PostgreSQL schemas with both empty and populated staging tables.
- `permissions.test.ts` — Locked/completed story guards, write-ban enforcement preserving owned reads, and cross-author isolation.
- `public-privacy.test.ts` — Ensuring public chapter lists and stable ID links never leak drafts or private work metadata.
- `publication.test.ts` — Direct and bulk chapter publication, atomic rollback on failure, draft vs published pointer separation, comic verified-page checks, and completed-story republish rules.
- `retired-comic-zip.test.ts` — Rejection of direct comic ZIP commits and idle rejection of legacy queued comic ZIP jobs.
- `schedule.test.ts` — Future scheduled publication, revision freezing on edit, bulk atomic validation, schedule cancellation, command replay, and cross-author isolation.
- `schema.test.ts` — DB constraints keeping chapter positions atomic and revision pointers scoped to their owning chapter.
- `storage-limits.test.ts` — DB-free stream/download termination on oversized S3 archive and media responses.
- `versions.test.ts` — Create-key idempotency, immutable draft revisions, normalized duplicate title rejection, and published title reservation.
- `worker-races.test.ts` — `ChapterPublicationWorker` lease fencing, expired-session tolerance, live ban 60s rechecks, cancel-vs-claim races, lock blocking, transient retry backoff, and revoked-grant handling.
- `zip-jobs.test.ts` — Async ZIP prepare idempotency, invalid-image rejection, uncapped contiguous chapter prep, bounded diagnostics, lease expiry reclamation, and worker fencing.
- `zip-parser.test.ts` — DB-free streamed ZIP reader (`readZip`), CRC32 checks, unsafe path rejection, byte/entry limits, and symlink/ZIP64 rejection.
- `zip-readers.test.ts` — DB-free numeric comic page ordering, `__MACOSX` filtering, malformed archive rejection, and novel DOCX/UTF-8 parsing without XXE.

## Prerequisites & Running

Most files require `TEST_DATABASE_URL` (`*_test` PostgreSQL) via `createChapterFixture` / `createHttpHarness` (and `FakeArchiveStorage` for ZIP job tests). `zip-parser.test.ts`, `zip-readers.test.ts`, and `storage-limits.test.ts` have no database dependency.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only chapter tests (requires TEST_DATABASE_URL)
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/chapters/*.test.ts

# Run DB-free parser/storage unit specs directly
npx tsx --test test/chapters/zip-parser.test.ts test/chapters/zip-readers.test.ts test/chapters/storage-limits.test.ts
```
