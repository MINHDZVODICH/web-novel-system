import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  CHAPTER_WORK_ACCESS,
  type ChapterWorkAccess,
} from "../../shared/contracts/chapters";
import { MediaPolicyReader } from "./media-policy.service";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { MediaRepository } from "./media.repository";
import { LocalAssetBridgeMediaStorage } from "../../core/storage/local-asset-bridge-storage";
import { coverLimits, InvalidCover, verifyImage, type ImageLimits } from "../../core/media/verify-image";
import {
  MEDIA_STORAGE,
  type MediaStorage,
} from "../../core/storage/media-storage";
import {
  AUTHOR_WRITE_ACCESS,
  type AuthorWriteAccess,
} from "../../shared/contracts/author-access";
import {
  MEDIA_VISIBILITY,
  type MediaVisibility,
} from "../../shared/contracts/media";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import type { Principal } from "../../shared/contracts/auth";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
const uploadInput = z
  .object({
    purpose: z.literal("cover"),
    fileName: z.string().min(1).max(255),
    contentType: z.enum(["image/jpeg", "image/png"]),
    sizeBytes: z.number().int().min(1).max(5242880),
  })
  .strict();
const profileUploadInput = z
  .object({
    purpose: z.enum(["avatar", "banner"]),
    fileName: z.string().min(1).max(255),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    sizeBytes: z.number().int().min(1).max(5242880),
  })
  .strict()
  .refine(
    (v) => v.purpose !== "avatar" || v.sizeBytes <= 2097152,
    "Avatar size must not exceed 2 MiB.",
  );
const anyUploadInput = z.union([
  uploadInput,
  profileUploadInput,
]);
const uploadLifetime = 300000;
const profileImageLimits: Record<"avatar" | "banner", ImageLimits> = {
  avatar: {
    maxImageBytes: 2097152,
    maxPixels: 20000000,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
  banner: {
    maxImageBytes: 5242880,
    maxPixels: 20000000,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  },
};
const validationMessageForPurpose = (purpose: unknown) =>
  purpose === "avatar"
    ? "Choose a JPEG, PNG, or WebP avatar no larger than 2 MiB."
    : purpose === "banner"
      ? "Choose a JPEG, PNG, or WebP banner no larger than 5 MiB."
      : "Choose a JPEG or PNG cover no larger than 5 MiB.";
export const mediaNotFound = () =>
  new ApiFailure(404, "MEDIA_404", "Cover not found.");
@Injectable()
export class MediaService {
  constructor(
    @Inject(MediaRepository) private readonly repo: MediaRepository,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    @Inject(AUTHOR_WRITE_ACCESS) private readonly writes: AuthorWriteAccess,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(CHAPTER_WORK_ACCESS) private readonly works: ChapterWorkAccess,
    @Inject(MediaPolicyReader) private readonly policies: MediaPolicyReader,
    @Optional()
    @Inject(MEDIA_VISIBILITY)
    private readonly visibility?: MediaVisibility,
  ) {}
  private async assertUploadAllowed(
    tx: import("../../core/database/database.service").DbTx,
    p: Principal,
    purpose: "cover" | "avatar" | "banner",
  ) {
    if (purpose === "avatar" || purpose === "banner") {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${p.userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({ where: { id: p.userId } });
      if (!user || user.status !== "active")
        throw new ApiFailure(401, "AUTH_401", "Authentication is required.");
    } else {
      await this.writes.assertAllowed(tx, p);
    }
  }
  async requestUpload(p: Principal, body: unknown) {
    const parsed = anyUploadInput.safeParse(body);
    if (!parsed.success) {
      const requestedPurpose =
        body && typeof body === "object"
          ? (body as { purpose?: unknown }).purpose
          : undefined;
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        validationMessageForPurpose(requestedPurpose),
      );
    }
    const input = parsed.data;
    const local = Boolean(this.localStorage);
    const asset = await this.repo.db.transaction(async (tx) => {
      await this.assertUploadAllowed(tx, p, input.purpose);
      const id = randomUUID();
      return tx.mediaAsset.create({
        data: {
          id,
          ownerId: p.userId,
          purpose: input.purpose,
          sourceKey: local ? `local:${input.purpose}-upload/${id}` :
            "staging/" +
            p.userId +
            "/" +
            id +
            "/" +
            (input.purpose === "avatar" || input.purpose === "banner"
              ? `${input.purpose}/`
              : "") +
            "upload",
          declaredMime: input.contentType,
          declaredSize: input.sizeBytes,
          createdAt: this.clock.now(),
        },
      });
    });
    const expiresAt = new Date(asset.createdAt.getTime() + uploadLifetime).toISOString();
    if (local) return {
      assetId: asset.id,
      upload: { method: "POST" as const, url: `/api/v1/media/uploads/${asset.id}/local-file`, fields: {} },
      expiresAt,
    };
    try {
      const grant = await this.storage.createUpload({
        id: asset.id,
        ownerId: p.userId,
        key: asset.sourceKey,
        mime: input.contentType,
        sizeBytes: input.sizeBytes,
      });
      return {
        assetId: asset.id,
        upload: {
          method: "POST" as const,
          url: grant.url,
          fields: grant.fields,
        },
        expiresAt,
      };
    } catch {
      throw new ApiFailure(
        503,
        "MEDIA_503",
        "Cover upload is currently unavailable. Please try again.",
      );
    }
  }
  private get localStorage() {
    return this.storage instanceof LocalAssetBridgeMediaStorage && this.storage.acceptsLocalUploads
      ? this.storage : null;
  }
  async uploadLocalCover(p: Principal, id: string, bytes?: Buffer) {
    const storage = this.localStorage;
    if (!storage) throw mediaNotFound();
    const checkAsset = (asset: Awaited<ReturnType<MediaRepository["find"]>>) => {
      if (
        !asset ||
        asset.ownerId !== p.userId ||
        (asset.purpose !== "cover" &&
          asset.purpose !== "avatar" &&
          asset.purpose !== "banner") ||
        asset.sourceKey !== `local:${asset.purpose}-upload/${id}`
      ) {
        throw mediaNotFound();
      }
      return asset;
    };
    const asset = checkAsset(await this.repo.find(id));
    const purpose = asset.purpose as "cover" | "avatar" | "banner";
    if (asset.state === "ready") return null;
    if (asset.state !== "pending" || this.clock.now().getTime() >= asset.createdAt.getTime() + uploadLifetime)
      throw mediaNotFound();
    const invalidUpload = () => new ApiFailure(
      400,
      "VALIDATION_400",
      validationMessageForPurpose(purpose),
    );
    if (!bytes || bytes.length !== asset.declaredSize) throw invalidUpload();
    const limits =
      purpose === "cover" ? coverLimits : profileImageLimits[purpose];
    const image = await verifyImage(bytes, limits).catch((error) => {
      if (error instanceof InvalidCover) throw invalidUpload();
      throw error;
    });
    if (image.mime !== asset.declaredMime) throw invalidUpload();
    return this.repo.db.transaction(async (tx) => {
      await this.assertUploadAllowed(tx, p, purpose);
      const current = checkAsset(await this.repo.lock(tx, id));
      if (current.state === "ready") return null;
      if (current.state !== "pending" || this.clock.now().getTime() >= current.createdAt.getTime() + uploadLifetime)
        throw mediaNotFound();
      const verifiedObjectKey = await storage.saveLocalCover(id, image.bytes, image.mime);
      const now = this.clock.now();
      await tx.mediaAsset.update({
        where: { id },
        data: {
          state: "ready", sourceVersionId: id, verifiedObjectKey, checksum: image.checksum,
          width: image.width, height: image.height, mime: image.mime, sizeBytes: image.bytes.length,
          readyAt: now, reconciledAt: now,
        },
      });
      return null;
    });
  }
  async readLocalCover(name: string, expires: number, signature: string) {
    const bytes = await this.localStorage?.readSignedCover(name, expires, signature);
    if (!bytes) throw mediaNotFound();
    return bytes;
  }
  async complete(p: Principal, id: string) {
    const a = await this.repo.find(id);
    if (!a || a.ownerId !== p.userId || a.purpose === "chapter_page") throw mediaNotFound();
    if (a.state === "pending")
      throw new ApiFailure(
        409,
        "MEDIA_409",
        a.purpose === "avatar"
            ? "Your avatar is still being verified."
            : a.purpose === "banner"
              ? "Your banner is still being verified."
              : "Your cover is still being verified.",
        { retryAfter: 2 },
      );
    if (a.state === "rejected")
      throw new ApiFailure(
        400,
        "VALIDATION_400",
        a.purpose === "avatar"
            ? "The avatar could not be verified. Choose a JPEG, PNG or WebP image up to 2 MiB and 20 megapixels."
            : a.purpose === "banner"
              ? "The banner could not be verified. Choose a JPEG, PNG or WebP image up to 5 MiB and 20 megapixels."
              : "The cover could not be verified. Choose a JPEG or PNG no larger than 5 MiB.",
        { reason: a.errorCode },
      );
    if (a.state !== "ready") throw mediaNotFound();
    return {
      assetId: a.id,
      state: "ready" as const,
      width: a.width!,
      height: a.height!,
    };
  }
  async access(p: Principal | null, id: string) {
    const a = await this.repo.find(id);
    if (!a || a.state !== "ready" || !a.verifiedObjectKey || a.purpose === "chapter_page")
      throw mediaNotFound();
    const isProfileMedia = a.purpose === "avatar" || a.purpose === "banner";
    const isOwner = a.ownerId === p?.userId;
    let allowed = false;
    if (isProfileMedia) {
      if (isOwner) {
        allowed = true;
      } else {
        const rows = await this.repo.db.client.$queryRaw<
          Array<{ id: string; status: string; privacy: { publicProfile?: boolean } | null }>
        >`
          SELECT u.id, u.status, us.privacy
          FROM users u
          LEFT JOIN user_settings us ON us.user_id = u.id
          WHERE (u.avatar_id = ${a.id}::uuid OR u.banner_id = ${a.id}::uuid)
        `;
        for (const u of rows) {
          if (u.status !== "active") continue;
          if (u.privacy?.publicProfile === false) continue;
          if (p?.userId) {
            const blocks = await this.repo.db.client.$queryRaw<Array<{ hit: number }>>`
              SELECT 1 AS hit FROM user_blocks
              WHERE (blocker_id = ${p.userId}::uuid AND blocked_id = ${u.id}::uuid)
                 OR (blocker_id = ${u.id}::uuid AND blocked_id = ${p.userId}::uuid)
              LIMIT 1
            `;
            if (blocks.length > 0) continue;
          }
          allowed = true;
          break;
        }
      }
    } else {
      if (isOwner) {
        allowed = true;
      } else {
        allowed = (await this.visibility?.canReadAsset(p, id)) ?? false;
      }
    }
    if (!allowed) throw mediaNotFound();
    const expiresAt = new Date(this.clock.now().getTime() + 300000);
    try {
      const url = await this.storage.signAccess(a.verifiedObjectKey, expiresAt);
      return {
        url,
        expiresAt: expiresAt.toISOString(),
      };
    } catch (error) {
      if (error instanceof ApiFailure) throw error;
      throw new ApiFailure(
        503,
        "MEDIA_503",
        "The cover could not be loaded. Please try again.",
      );
    }
  }
  async lockReadyCover(
    tx: import("../../core/database/database.service").DbTx,
    ownerId: string,
    assetId: string,
  ) {
    const a = await this.repo.lock(tx, assetId);
    if (!a || a.ownerId !== ownerId || a.purpose !== "cover")
      throw mediaNotFound();
    if (a.state !== "ready" || !a.checksum || !a.width || !a.height)
      throw new ApiFailure(
        409,
        "MEDIA_409",
        "This cover is not ready. Please prepare the cover again.",
      );
    return {
      assetId: a.id,
      checksum: a.checksum,
      width: a.width,
      height: a.height,
    };
  }
  async replaceCover(
    tx: import("../../core/database/database.service").DbTx,
    workId: string,
    ownerId: string,
    oldCoverId: string,
    newCoverId: string,
  ) {
    for (const id of [...new Set([oldCoverId, newCoverId])].sort())
      await this.repo.lock(tx, id);
    await this.lockReadyCover(tx, ownerId, newCoverId);
    if (oldCoverId === newCoverId) return;
    await this.attachCover(tx, workId, newCoverId);
    await tx.mediaReference.deleteMany({
      where: { workId, assetId: oldCoverId },
    });
  }
  async attachCover(
    tx: import("../../core/database/database.service").DbTx,
    workId: string,
    assetId: string,
  ) {
    const a = await this.repo.lock(tx, assetId);
    if (!a || a.state !== "ready")
      throw new ApiFailure(
        409,
        "MEDIA_409",
        "This cover is no longer available. Please prepare the cover again.",
      );
    await tx.mediaReference.upsert({
      where: { workId_assetId: { workId, assetId } },
      create: { workId, assetId },
      update: {},
    });
  }
}
