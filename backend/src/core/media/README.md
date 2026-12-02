# Core Media Validation (`src/core/media`)

Shared `sharp`-based image validation and re-encoding pipeline used by both backend media verification and [`lambdas/image-verifier`](../../../lambdas/image-verifier/README.md).

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `verify-image.ts` | `InvalidCover`, `ImageLimits`, `coverLimits`, `verifyImage`, `verifyCover`, `verifyPage` | Checks byte size and PNG/JPEG/WebP magic bytes, validates single-frame dimensions and `maxPixels` via `sharp`, auto-rotates EXIF orientation, re-encodes to strip unsafe metadata, verifies output byte budget (`5,242,880` bytes default for `coverLimits`), and returns `{ bytes, mime, width, height, checksum }` (SHA-256). |
