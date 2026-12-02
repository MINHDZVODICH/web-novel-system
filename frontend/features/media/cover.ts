import { apiRequest, ApiError } from "@/shared/api/client";

export type LocalCover = {
  previewDataUrl: string;
  width: number;
  height: number;
};

export type UploadGrant = {
  assetId: string;
  upload: {
    method: "POST";
    url: string;
    fields: Record<string, string>;
  };
  expiresAt: string;
};

export async function readLocalCover(file: File): Promise<LocalCover> {
  if (
    !["image/jpeg", "image/png"].includes(file.type) ||
    file.size < 1 ||
    file.size > 5242880
  ) {
    throw new Error("Choose a JPEG or PNG cover no larger than 5 MiB.");
  }

  let width = 0;
  let height = 0;

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      bitmap.close();
    } catch {
      throw new Error("This image could not be read. Choose another cover.");
    }
  } else {
    const img = new Image();
    const url = URL.createObjectURL(file);
    try {
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("This image could not be read."));
        img.src = url;
      });
      width = img.naturalWidth;
      height = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  const previewDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("This image could not be read."));
    reader.readAsDataURL(file);
  });

  return { previewDataUrl, width, height };
}

export async function prepareCover(
  file: File,
  signal?: AbortSignal,
): Promise<{ assetId: string }> {
  signal?.throwIfAborted();
  await readLocalCover(file);
  return uploadImage(file, "cover", signal);
}

export async function uploadImage(file: File, purpose: "cover" | "avatar" | "banner", signal?: AbortSignal) {
  const grantRes = await apiRequest<UploadGrant>("/media/uploads", {
    method: "POST",
    body: {
      purpose,
      fileName: file.name,
      contentType: file.type,
      sizeBytes: file.size,
    },
    signal,
  });

  const grant = grantRes.data;
  signal?.throwIfAborted();

  const data = new FormData();
  for (const [key, value] of Object.entries(grant.upload.fields)) {
    data.append(key, value);
  }
  data.append("file", file);

  const localUpload = `/media/uploads/${grant.assetId}/local-file`;
  if (grant.upload.url === `/api/v1${localUpload}`) {
    await apiRequest(localUpload, { method: "POST", body: data, signal });
  } else try {
    const uploadRes = await fetch(grant.upload.url, {
      method: "POST",
      body: data,
      credentials: "omit",
      mode: "cors",
      signal,
    });
    if (!uploadRes.ok) {
      throw new Error("Upload failed.");
    }
  } catch {
    signal?.throwIfAborted();
    throw new ApiError(
      503,
      "MEDIA_UPLOAD_UNKNOWN",
      "The upload result is unknown. Check the image again before trying another upload.",
    );
  }

  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    signal?.throwIfAborted();
    try {
      await apiRequest(`/media/uploads/${grant.assetId}/completion`, {
        method: "POST",
        body: {},
        signal,
      });
      return { assetId: grant.assetId };
    } catch (e) {
      signal?.throwIfAborted();
      if (e instanceof ApiError && e.status === 409 && e.code === "MEDIA_409") {
        const retryAfter = Math.max(
          1,
          Math.min(10, Number(e.details.retryAfter) || 2),
        );
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, retryAfter * 1000);
          const cleanup = () => {
            clearTimeout(timer);
            reject(signal?.reason || new DOMException("Aborted", "AbortError"));
          };
          signal?.addEventListener("abort", cleanup, { once: true });
        });
        continue;
      }
      throw e;
    }
  }

  throw new ApiError(
    409,
    "MEDIA_PENDING",
    "Your image is still being verified.",
    { assetId: grant.assetId },
  );
}
