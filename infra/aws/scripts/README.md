# AWS Automation Scripts (`infra/aws/scripts`)

Node.js ESM scripts and `node:test` suites for validating, packaging, deploying, smoke-testing, and managing lifecycle costs of the `infra/aws` CloudFormation stacks.

## Scripts

| File | Purpose |
| --- | --- |
| [`deploy.mjs`](deploy.mjs) | Full idempotent deployment pipeline across `00-registry` through `04-compute-edge`: validates templates locally and via AWS CLI, manages generated secrets/CloudFront keypairs in `--state-file` (default under `infra/aws/dist/`), builds/uploads `image-verifier.zip` and 5 Docker images (`frontend`, `backend`, `seed`, `opencode`, `ssm-sync`) unless `--skip-build`, locks `03-media` CORS/OAC to the live CloudFront ARN/origin, checks SES sender verification, runs one-off `db-migrate` and `db-seed` Fargate tasks (unless `--skip-seed`), and waits for ECS service stability. Supports `--db-snapshot-id <id>` (or `DB_SNAPSHOT_ID` env) to restore `02-data` RDS from a manual snapshot after hibernation. |
| [`cost-control.mjs`](cost-control.mjs) | Manages running AWS costs via `--action <pause|resume|hibernate|teardown>`:<br>• `pause`: Suspends ECS Application Auto Scaling (min=0), scales all 4 ECS services and the EC2 ASG to 0, and stops RDS (NAT Gateway, ALB, and ElastiCache remain provisioned).<br>• `resume`: Starts RDS (waiting if currently stopping), restores EC2 ASG and all 4 ECS services to 1, re-enables Application Auto Scaling (min=1), and waits for `services-stable`.<br>• `hibernate` *(requires `--yes` or `--dry-run`)*: Ensures RDS is available and creates or reuses a manual snapshot (`--snapshot-id`, default `<prefix>-postgres-hibernate-YYYYMMDD`), stops CloudTrail and empties its log bucket, deletes `04-compute-edge` -> `02-data` -> `01-network` (removing NAT Gateway, ALB, ElastiCache, ECS, and EC2 charges) while preserving `03-media` (`MediaBucket`) and `00-registry` (ECR), and prunes untagged ECR digests.<br>• `teardown` *(requires `--yes` or `--dry-run`)*: Stops CloudTrail, empties CloudTrail/Artifacts S3 buckets and all 4 ECR repositories, and deletes all 5 stacks in reverse order (`MediaBucket` has `DeletionPolicy: Retain`). |
| [`package-lambda.mjs`](package-lambda.mjs) | Builds `infra/aws/dist/image-verifier.zip` inside a `linux/amd64` `node:22-bookworm-slim` container using `esbuild` (`backend/lambdas/image-verifier/handler.ts`), `sharp@0.35.5` native Linux x64 binaries, and `fflate`. Supports `--dry-run`. |
| [`smoke-test-cloud.mjs`](smoke-test-cloud.mjs) | Runs live post-deploy checks against `--url <cloudfront-url>`: `/health/ready` (`redis=connected`), `/api/v1/home` cold vs. warm latency, `/api/v1/taxonomies`, optional login `__Secure-refresh` cookie flags, signed `/verified/*` cover `200`, unsigned CloudFront `403`, direct S3 `403`, direct ALB bypass block, `/opencode/api/model` `200`, `/opencode/api/integration` `403`, and path-traversal `403`. |
| [`validate-templates.mjs`](validate-templates.mjs) | Parses CloudFormation short tags (`!Ref`, `!Sub`, `!GetAtt`, etc.) and enforces cross-stack wiring and security/architecture invariants across all 5 templates. |
| [`deploy-lib.mjs`](deploy-lib.mjs) | Shared CLI parser, secret/keypair generators, parameter redaction, stack output parser, `upsertCloudFormationStack`, and AWS CLI runner. |
| [`deploy-lib.test.mjs`](deploy-lib.test.mjs) | Unit tests for `deploy-lib.mjs`, `deploy.mjs` helpers, and `cost-control.mjs` (`pause`, `resume`, `hibernate`, `teardown`). |
| [`validate-templates.test.mjs`](validate-templates.test.mjs) | Unit tests for `validate-templates.mjs` parser and invariant rejections. |

## Common Commands

```powershell
# Validate templates and run unit tests locally
node infra/aws/scripts/validate-templates.mjs
node --test infra/aws/scripts/*.test.mjs

# Dry-run deployment plan (redacts secret parameters)
node infra/aws/scripts/deploy.mjs --ops-email ops@example.com --dry-run

# Hibernate environment (save RDS snapshot, keep 03-media & 00-registry)
node infra/aws/scripts/cost-control.mjs --action hibernate --yes

# Wake environment from a saved RDS snapshot
node infra/aws/scripts/deploy.mjs --ops-email ops@example.com --db-snapshot-id novelverse-postgres-hibernate-YYYYMMDD --skip-build --skip-seed
```
