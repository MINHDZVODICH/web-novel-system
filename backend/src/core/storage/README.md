# Object Storage & Delivery Signing (`src/core/storage`)

Storage interfaces and implementations for private media assets, chapter import ZIP archives, CloudFront signed delivery URLs, and non-production local asset bridging. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `media-storage.ts` | `MediaStorage`, `MEDIA_STORAGE`, `MediaReconciliation`, `MEDIA_RECONCILIATION`, `UploadAsset`, `UploadGrant`, `ImageInputTooLarge` | Port interfaces and Nest DI tokens for presigned staging uploads, versioned object reads/deletes, reconciliation (`listSourceVersions`, `requeueVerification`), and signed delivery URLs. |
| `s3-media-storage.ts` | `S3MediaStorage` | AWS S3 + SQS implementation of `MediaStorage` / `MediaReconciliation` enforcing exact S3 `VersionId` reads/deletes and CloudFront URL signing. |
| `cloudfront-signer.ts` | `signMediaUrl` | Generates time-bounded CloudFront signed URLs via `@aws-sdk/cloudfront-signer` (`CLOUDFRONT_MEDIA_DOMAIN`, `CLOUDFRONT_KEY_PAIR_ID`, `CLOUDFRONT_PRIVATE_KEY`). |
| `local-asset-bridge-storage.ts` | `LocalAssetBridgeMediaStorage`, `resolveDefaultAssetsDir` | Non-production (`development` / `test` only) bridge implementing `MediaStorage` and `MediaReconciliation` for `local:` seeded assets, HMAC-signed `local-upload:` dev uploads under `storage/uploads`, and optional delegation to `S3MediaStorage`. |
| `archive-storage.ts` | `ArchiveStorage`, `ARCHIVE_STORAGE`, `ArchiveUploadInput`, `ArchiveUpload`, `ArchiveInputTooLarge` | Port interface and DI token for presigned `archives/<ownerId>/<importId>/source.zip` uploads, version listing, bounded streaming, and exact-version deletion. |
| `s3-archive-storage.ts` | `S3ArchiveStorage` | AWS S3 implementation of `ArchiveStorage` using `createPresignedPost` (`application/zip`, exact byte-range condition) and `GetObjectCommand`/`DeleteObjectCommand` with `VersionId`. |
