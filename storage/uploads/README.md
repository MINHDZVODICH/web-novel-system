# Local Development Uploads (`storage/uploads`)

Local disk target for user and author image uploads in `development` mode when `S3_MEDIA_BUCKET` is not configured.

## Behavior

- Managed by `LocalAssetBridgeMediaStorage.saveLocalCover` and `readSignedCover` in [`backend/src/core/storage/local-asset-bridge-storage.ts`](../../backend/src/core/storage/local-asset-bridge-storage.ts).
- Stored files follow `<uuid>.<jpg|png|webp>` and are served via HMAC-signed URLs at `/api/v1/media/local-files/:name`.
- In Docker Compose, `/app/storage` symlinks to `/data/storage` on the `novelverse_data` volume so `/data/storage/uploads` persists across restarts.
- **Not used in production/AWS:** `NODE_ENV=production` prohibits `LOCAL_ASSET_BRIDGE` and sends uploads through presigned S3 POST (`staging/`) -> `image-verifier` Lambda -> S3 `verified/`.
- Contains [`.gitkeep`](.gitkeep) and local development upload fixtures.
