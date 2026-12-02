# AWS Infrastructure (`infra/aws`)

Modular AWS CloudFormation templates and Node.js automation scripts for deploying **NovelVerse** to `ap-southeast-1` (Option 2 hybrid compute: ECS Fargate + ECS on EC2 ASG/EBS).

## CloudFormation Stacks

Stacks deploy sequentially in `STACK_ORDER` without `Export`/`Fn::ImportValue`; [`scripts/deploy.mjs`](scripts/deploy.mjs) passes outputs explicitly as parameters between stacks:

| Order | Template | Provisioned Resources |
| --- | --- | --- |
| 1 | [`00-registry.yaml`](00-registry.yaml) | Four ECR repositories (`<Prefix>/frontend`, `<Prefix>/backend`, `<Prefix>/opencode`, `<Prefix>/ssm-sync`, scan-on-push, AES256, keep-last-5 lifecycle) and private versioned `ArtifactsBucket` (S3) for Lambda packages. |
| 2 | [`01-network.yaml`](01-network.yaml) | 2-AZ VPC (`10.20.0.0/16`) with Public, Private App, and Private Data subnets, configurable `NatGatewayCount` (`1` or `2`), S3 Gateway VPC Endpoint, 7-day VPC Flow Logs, and layered security groups (`AlbSG` restricted to `CloudFrontPrefixListId`, `AppFargateSG`, `WorkerEc2SG`, `DataSG`). |
| 3 | [`02-data.yaml`](02-data.yaml) | Private RDS PostgreSQL 17 (`db.t4g.micro`, encrypted gp3, `EnableMultiAz`, `EnableDeletionProtection`, `DbBackupRetentionPeriod`, optional `DbSnapshotIdentifier` restore) + Secrets Manager `DbSecret`, and ElastiCache Redis 7.1 (`cache.t4g.micro`, at-rest encryption, optional TLS/AUTH token) + `RedisSecret`. |
| 4 | [`03-media.yaml`](03-media.yaml) | Private versioned `MediaBucket` (`DeletionPolicy: Retain`, `archives/` -> `GLACIER_IR` at 30 days, `staging/` expiry at 7 days, CORS, S3->SQS `staging/` trigger), `VerifyQueue`/`ResultQueue` + DLQs, `image-verifier` Lambda (`nodejs22.x`, `x86_64`), SNS `OpsAlertTopic` + DLQ CloudWatch Alarms, and IAM policies (`UploadPolicy`, `WorkerMediaPolicy`, `CloudSeedPolicy`, `SesSendPolicy`). |
| 5 | [`04-compute-edge.yaml`](04-compute-edge.yaml) | ECS Cluster (`containerInsights: enabled`), Fargate `FrontendService` & `BackendService` (CPU 60% auto scaling 1–4), EC2 Capacity Provider (`t3.small` ASG with 30 GB encrypted `gp3` EBS mounting `/mnt/ebs/opencode`) running `WorkerService` (`workers:all`) and `OpenCodeService` (`opencode` + `ssm-sync`), Cloud Map DNS (`<Prefix>.local`), Public ALB (`X-Origin-Verify` enforcement), CloudFront (`*.cloudfront.net`, OAC + Signed URLs on `/verified/*`), Secrets Manager secrets, `/<Prefix>/opencode/active-model` SSM parameter, CloudWatch Dashboard & 4 Alarms, CloudTrail, and `$30/mo` AWS Budgets. |

## Files & Subdirectories

- [`package.json`](package.json) / [`package-lock.json`](package-lock.json) — Installs `yaml` used by the local template validator.
- [`scripts/`](scripts/README.md) — Deployment, lifecycle/cost-control (`pause`, `resume`, `hibernate`, `teardown`), Lambda packaging, template validation, and cloud smoke-test scripts.
- `dist/` *(gitignored, created at runtime)* — Stores local build output (`image-verifier.zip`) and idempotent deployment state files; never commit or inspect secrets stored there.

## Quick Verification

```powershell
npm --prefix infra/aws ci
node infra/aws/scripts/validate-templates.mjs
node --test infra/aws/scripts/*.test.mjs
```
