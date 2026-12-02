# OpenCode SSM Token Sync (`infra/opencode/ssm-sync`)

Lightweight AWS ECS sidecar container (`novelverse/ssm-sync`) that watches the OpenCode server token file on the shared `/home/opencode` EBS mount and syncs changes to AWS Systems Manager Parameter Store as a `SecureString`.

## Files

| File | Purpose |
| --- | --- |
| [`Dockerfile`](Dockerfile) | Builds a non-root (`10001:10001`) `node:22-alpine` runtime image executing `node sync-token.mjs`. |
| [`package.json`](package.json) / [`package-lock.json`](package-lock.json) | Declares `@aws-sdk/client-ssm` dependency and `node --test` script. |
| [`sync-token.mjs`](sync-token.mjs) | Polls `TOKEN_FILE_PATH` (default `/home/opencode/.local/share/opencode/server-token.txt`) every `SYNC_INTERVAL_MS` (default `5000` ms), hashes the trimmed token with SHA-256 to avoid redundant SSM writes, and runs `PutParameterCommand` (`Type: 'SecureString'`, `Overwrite: true`) against `OPENCODE_TOKEN_SSM_PARAM` in `AWS_REGION` (`ap-southeast-1` default) without logging raw token values. |
| [`sync-token.test.mjs`](sync-token.test.mjs) | `node:test` unit and CLI subprocess tests covering missing/empty skips, hash deduplication, transient error retries, and `SIGTERM` shutdown. |
| [`.dockerignore`](.dockerignore) | Excludes `node_modules` and `*.test.mjs` from Docker build contexts. |

## Verification

```powershell
npm --prefix infra/opencode/ssm-sync test
```
