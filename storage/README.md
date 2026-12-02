# Storage (`storage`)

Local workspace and container storage root shared across backend seeding/imports, frontend static asset serving, and development media uploads.

In Docker Compose (`compose.yaml`, `backend/docker-entrypoint.sh`, `frontend/docker-entrypoint.sh`), `/app/storage` inside running containers symlinks to `/data/storage` on the persistent `novelverse_data` volume.

## Subdirectories

| Directory | Purpose |
| --- | --- |
| [`import/`](import/README.md) | Staged canonical import manifests, sanitized JSON datasets, and seed UUID mappings used by `backend/scripts/prepare-import.ts`, `import.ts`, and `seed-dev.ts`. |
| [`public/`](public/README.md) | Public static web and seed assets (`storage/public/assets/`) served at `/assets/*` in Next.js and resolved locally via `LocalAssetBridgeMediaStorage`. |
| [`uploads/`](uploads/README.md) | Local development target directory for user/author image uploads (not used in AWS/production, where uploads go to private S3). |
