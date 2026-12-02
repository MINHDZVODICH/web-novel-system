# Backend Lambdas

AWS Lambda function sources and build tooling used by the backend media verification pipeline.

## Subdirectories

| Directory | Purpose |
| --- | --- |
| [`image-verifier/`](./image-verifier/README.md) | SQS-triggered Node.js 22 image verification Lambda (`handler`, `createObjectHandler`, `verifiedKey`) that validates staged S3 image uploads with `sharp` and writes verified objects to `verified/`. |

## Related Scripts

- `npm run media:build-verifier`: Bundles `lambdas/image-verifier/handler.ts` into `dist-verifier/` via `esbuild`.
- `npm run media:package-verifier`: Packages the verifier Lambda artifact via `../infra/aws/scripts/package-lambda.mjs`.
