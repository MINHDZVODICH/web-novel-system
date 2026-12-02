# Image Verifier Lambda

SQS-triggered AWS Lambda that processes S3 `ObjectCreated` events for `staging/` uploads, validates and re-encodes images using `sharp`, writes canonical outputs under `verified/`, and emits verification results to `MEDIA_RESULT_QUEUE_URL`.

## Files

| File | Key Exports / Responsibilities |
| --- | --- |
| `handler.ts` | `handler`, `createObjectHandler`, `verifiedKey` — parses SQS-wrapped S3 events, requires exact versioned `staging/<ownerId>/<assetId>/(avatar\|banner\|cover)/upload` keys, validates bytes via `verifyImage`, writes immutable objects to `verified/<assetId>/<sha256(versionId)>.(jpg\|png\|webp)`, and sends `MediaVerificationResult` messages to SQS with `batchItemFailures` reporting. Rejects retired `chapter_page` staging keys with `errorCode: "RETIRED_PURPOSE"`. |
| `verify-image.ts` | Re-exports `coverLimits`, `verifyCover`, `verifyPage`, `verifyImage`, and `InvalidCover` from [`src/core/media/verify-image.ts`](../../src/core/media/verify-image.ts). |
| `event-types.ts` | `S3ObjectEvent`, `MediaVerificationResult` type definitions shared between the Lambda handler and verification workflow. |
| `build.mjs` | `esbuild` bundler outputting CommonJS `dist-verifier/index.js` (`target: 'node22'`, `external: ['sharp']`) and copying `sharp`, `@img`, `detect-libc`, and `semver` runtime dependencies into `dist-verifier/node_modules`. |

## Environment & Build

- **Required Lambda env vars:** `S3_MEDIA_BUCKET`, `MEDIA_RESULT_QUEUE_URL` (plus AWS runtime `AWS_REGION`).
- **Local bundle command:** `npm run media:build-verifier` (`node lambdas/image-verifier/build.mjs`). Build/package in a Linux `x86_64` environment matching Lambda `nodejs22.x` before deployment.
