# Root Scripts

Workspace utility scripts invoked from the root `package.json`.

## Contents

- [`dev.mjs`](dev.mjs) — Unified local development launcher executed by `npm run dev` at the repository root.

## How `dev.mjs` Works

1. Verifies that `backend/.env` exists (copy `backend/.env.example` first if missing).
2. Starts the local PostgreSQL 17 container via `backend/compose.yaml` (`docker compose up -d --wait`).
3. Builds and starts the local OpenCode AI container (`novel-ai-engine` on port `4096`) via `frontend` scripts `ai:setup` and `ai:up`.
4. Launches `npm --prefix backend run dev` (`4000`) and `npm --prefix frontend run dev` (`3001`) side by side with `concurrently`.
5. On exit or `SIGINT`/`SIGTERM`/`SIGBREAK`, stops both the OpenCode and PostgreSQL containers while preserving Docker volumes and database state.

## Usage

```powershell
npm run dev
```
