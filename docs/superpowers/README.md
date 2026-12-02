# Design Specifications & Implementation Plans (`docs/superpowers`)

Design specifications and task-level implementation plans created for **NovelVerse** cloud deployment and final report alignment.

## Subdirectories

| Directory | Document | Summary |
| --- | --- | --- |
| `specs/` | [`2026-11-22-aws-deployment-design.md`](specs/2026-11-22-aws-deployment-design.md) | Technical design specification selecting Option 2 hybrid compute in `ap-southeast-1`, defining CloudFormation stack boundaries (`01-network`–`04-compute-edge`), identifying codebase readiness changes (ElastiCache Redis, `TRUST_PROXY_HOPS`, OpenCode proxy, cloud S3 seeding), and setting final report alignment rules. |
| `plans/` | [`2026-11-22-aws-deployment-implementation.md`](plans/2026-11-22-aws-deployment-implementation.md) | Step-by-step implementation plan covering backend Redis/rate-limiter/health work, frontend OpenCode proxy updates, AWS CloudFormation templates/scripts, live verification evidence capture, and final `.docx` report generation. |
