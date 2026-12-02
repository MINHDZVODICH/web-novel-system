# `frontend/features/media`

Client-side image validation and multi-step upload orchestration for covers, avatars, and profile banners.

| File | Key Exports |
| --- | --- |
| `cover.ts` | `LocalCover`, `UploadGrant`, `readLocalCover`, `prepareCover`, `uploadImage` |

- `readLocalCover(file)` validates JPEG/PNG format and size (`1` byte to `5,242,880` bytes), measures image dimensions, and generates a data URL preview.
- `uploadImage(file, purpose, signal)` requests an upload grant from `POST /media/uploads` (`cover`, `avatar`, or `banner`), uploads via local-file endpoint or CORS form POST, and polls `POST /media/uploads/:id/completion` up to 60 seconds on `MEDIA_409` (`MEDIA_PENDING` on timeout).
- `prepareCover(file, signal)` validates the cover locally and calls `uploadImage(file, "cover", signal)`.
