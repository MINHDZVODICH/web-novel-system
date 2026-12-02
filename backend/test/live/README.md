# Live AWS Acceptance Tests (`backend/test/live`)

Disposable end-to-end live acceptance test and cleanup utility exercising real PostgreSQL, S3, SQS, image-verifier Lambda/worker, and CloudFront delivery without mocked providers.

## Files

- `uc31-live.test.ts` — Full UC3.1 live flow (`UC31_LIVE=1`): preflight check via `checkUc31Environment()`, disposable `uc31*` user registration/login, author-terms acceptance, S3 presigned media upload and verification polling, idempotent `POST /works` replay after dropping the first response body, private draft isolation, CloudFront signed cover delivery, logout invalidation, relogin, and finally `cleanupLiveUsers`.
- `cleanup.ts` — `cleanupLiveUsers(db, ids)` and standalone CLI (`--username=uc31...` or user UUIDs) that assert `*_test` DB isolation, accept only `uc31*` identities, lock test users, revoke refresh families, remove media references/works, delete staging/verified S3 object versions, and retain DB receipts/tombstones per retention rules.

## Prerequisites & Running

Requires:
1. An isolated `*_test` database (`TEST_DATABASE_URL` and matching `DATABASE_URL`) with migrations and taxonomy/approved `author-terms` (`content/author-terms.json`) seeded.
2. Disposable AWS test resources configured (`AWS_REGION`, `S3_MEDIA_BUCKET`, `MEDIA_RESULT_QUEUE_URL`, `MEDIA_VERIFY_QUEUE_URL`, `CLOUDFRONT_MEDIA_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`) and running verification worker/Lambda.
3. Explicit opt-in via `UC31_LIVE=1`.

From `backend/`:

```bash
# 1. Verify prerequisites (non-zero if any check is BLOCKED)
node --env-file=.env.uc31-live --import tsx scripts/check-uc31-environment.ts
# or with env loaded: npm run check:uc31

# 2. Run live acceptance suite
UC31_LIVE=1 node --env-file=.env.uc31-live --import tsx --test test/live/uc31-live.test.ts
# or with env loaded: UC31_LIVE=1 npm run test:uc31:live
```
