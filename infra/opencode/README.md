# OpenCode AI Engine (`infra/opencode`)

Container configuration and runtime proxies for running the **OpenCode** (`2.2.6`) AI translation and Story Advisor service both locally (via Docker Compose) and on AWS ECS EC2.

## Files & Subdirectories

| Path | Purpose |
| --- | --- |
| [`Dockerfile`](Dockerfile) | Non-root (`10001:10001`) image pinned to `ghcr.io/anomalyco/opencode:2.2.6` digest; installs `opencode.jsonc`, `docker-entrypoint-cloud.sh`, and `oauth-relay-proxy.mjs`. |
| [`compose.yaml`](compose.yaml) | Local Docker Compose definition (`novel-ai-engine`) running `opencode serve` on `127.0.0.1:4096` with `read_only: true`, `cap_drop: ALL`, `no-new-privileges: true`, resource limits (`1.0` CPU, `1024M` RAM, `256` pids), persistent `opencode-state` volume, read-only workspace mount, and local frontend CORS rules. |
| [`opencode.jsonc`](opencode.jsonc) | Denies all tool/filesystem permissions (`"effect": "deny"` on `"*"`) so OpenCode operates strictly as an API-driven LLM service. |
| [`docker-entrypoint-cloud.sh`](docker-entrypoint-cloud.sh) | Entrypoint used by `OpenCodeTaskDefinition` in AWS (`infra/aws/04-compute-edge.yaml`). Starts `opencode serve` on `127.0.0.1:4097`, reuses or mints/verifies a server token via `opencode pair` into `OPENCODE_TOKEN_FILE` (`/home/opencode/.local/share/opencode/server-token.txt`), optionally connects `AI_PROVIDER_ID` (default `openai`) via `AI_PROVIDER_API_KEY` / `OPENAI_API_KEY`, and runs `oauth-relay-proxy.mjs` on `0.0.0.0:4096`. |
| [`oauth-relay-proxy.mjs`](oauth-relay-proxy.mjs) | HTTP and WebSocket reverse proxy (`4096 -> 4097`) that exposes `POST /api/integration/_oauth-callback-relay` for authenticated admin callers to complete loopback OAuth callbacks inside the container (query and HTML-hash token flows). |
| [`ssm-sync/`](ssm-sync/README.md) | Companion ECS sidecar container that syncs the generated OpenCode server token to AWS SSM Parameter Store (`SecureString`). |
