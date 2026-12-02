# Infrastructure

Infrastructure-as-Code, container definitions, and data-volume bootstrap assets for **NovelVerse**.

## Subdirectories

| Directory | Purpose |
| --- | --- |
| [`aws/`](aws/README.md) | Modular AWS CloudFormation templates (`00-registry.yaml`–`04-compute-edge.yaml`) and deployment, validation, smoke-test, Lambda-packaging, and cost-control scripts. |
| [`data-volume/`](data-volume/README.md) | Alpine seed image (`Dockerfile`, `entrypoint.sh`) that initializes the Docker Compose `novelverse_data` volume (`/data/pgdata` and `/data/storage`). |
| [`opencode/`](opencode/README.md) | Hardened OpenCode AI engine container (`Dockerfile`, `compose.yaml`, `opencode.jsonc`), cloud entrypoint/OAuth relay proxy, and [`ssm-sync/`](opencode/ssm-sync/README.md) token-sync sidecar. |
