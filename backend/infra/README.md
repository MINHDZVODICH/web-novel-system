# Backend Infrastructure Templates

Backend-local CloudFormation definitions for isolated test resource provisioning.

## Files

| File | Description |
| --- | --- |
| `uc31-media.yaml` | Standalone CloudFormation template for UC3.1 private media test resources (`AWS::S3::Bucket` `MediaBucket` with versioning, AES-256 encryption, public access block, TLS-only bucket policy, and `staging/` prefix event notifications; `VerifyQueue` / `ResultQueue` SQS queues with DLQs and CloudWatch alarms; `Verifier` Node.js 22.x `x86_64` Lambda + `VerifierRole` and `VerifierEvents` SQS mapping; and IAM managed policies `WorkerPermissions` and `ApiUploadPermissions`). |

## Notes

- `uc31-media.yaml` is a test-environment template and does not provision a CloudFront distribution or trusted key group; CloudFront configuration (`CLOUDFRONT_MEDIA_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`) must match an existing distribution.
- For full multi-stack AWS deployment templates and packaging scripts, see the repository-level `infra/aws/` directory (`npm run media:package-verifier` in [`package.json`](../package.json)).
