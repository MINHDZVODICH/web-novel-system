# Media Tests (`backend/test/media`)

Integration and unit tests for upload grants, image verification, result acknowledgment/reconciliation, garbage collection, retired `chapter_page` guards, profile media pipelines, and `LocalAssetBridgeMediaStorage`.

## Key Test Files

- `access.test.ts` — Owner-only signed access (`no-store`) for unattached ready covers and `404` concealment on foreign completion.
- `chapter-media-gc.test.ts` — Retaining chapter page assets referenced by prepared imports until expired imports are pruned (including >100 backlog handling).
- `chapter-media-privacy.test.ts` — Owner-only draft pages, public published pages, work-lock access denial, and work-ownership enforcement on page grants/attachments.
- `chapter-pages.test.ts` — PNG/static WebP page validation, animated/forged/oversized pixel rejection, frozen upload policies, bounded re-encoding, and import page asset reuse.
- `cleanup.test.ts` — 24h/pending GC exclusion, attach-vs-GC locking, cleanup claim fencing, and shared cover retention until last reference removal.
- `grants.test.ts` — Upload grant key/purpose/size/MIME/expiry binding, write-ban rejection, and pending completion handling.
- `local-asset-bridge.test.ts` — DB-free unit tests for `LocalAssetBridgeMediaStorage` signed URL verification, production config rejection, path traversal/symlink escape prevention, trusted origin enforcement, and S3 isolation.
- `local-profile-media.test.ts` — Avatar and banner uploads via `LocalAssetBridgeMediaStorage` for regular readers and public delivery (`TEST_DATABASE_URL`).
- `profile-media-pipeline.test.ts` — End-to-end avatar/banner upload, verification, completion, linking, visibility/block matrix, cleanup of retired media, and link-vs-sweep bounds.
- `reconcile.test.ts` — Exact staging version requeue under job leases and excluding `local:` keys from pending reconciliation batches.
- `results.test.ts` — Idempotent verification result handling, correlation checks, post-commit SQS acknowledgment, and discarded-version retention cleanup.
- `retired-media.test.ts` — Verifying media deletion operational tables exist without foreign keys to `works`.
- `retired-purpose.test.ts` — Ensuring the media service rejects retired `chapter_page` upload grants/completions without signing.
- `verifier.test.ts` — DB-free tests for `verifyCover` (`lambdas/image-verifier/verify-image.ts`) and `createObjectHandler` (`lambdas/image-verifier/handler.ts`) format/byte checks, EXIF/ICC stripping, exact-version reads, and fast-rejection of retired chapter pages.
- `work-object-cleanup.test.ts` — Work-delete cleanup fencing, preventing late page resurrection, comic/novel archive cleanup, and lease reclamation.

## Prerequisites & Running

Most files require an isolated `*_test` PostgreSQL database (`TEST_DATABASE_URL`) via `createHttpHarness` / `FakeMediaStorage` / `FakeArchiveStorage`. `local-asset-bridge.test.ts` and `verifier.test.ts` have no database dependency.

From `backend/`:

```bash
# Run via the full sequential integration suite
node --env-file=.env.uc31-test --import tsx scripts/test-integration.ts

# Run only media tests (requires TEST_DATABASE_URL)
node --env-file=.env.uc31-test --import tsx --test --test-concurrency=1 test/media/*.test.ts

# Run DB-free media unit tests directly
npx tsx --test test/media/local-asset-bridge.test.ts test/media/verifier.test.ts
```
