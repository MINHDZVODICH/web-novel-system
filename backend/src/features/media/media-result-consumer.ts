import { RetiredMediaService } from "./retired-media.service";
import { Inject, Injectable } from "@nestjs/common";
import { createHash } from "node:crypto";
import { z } from "zod";
import { MediaPolicyReader } from "./media-policy.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { MediaRepository } from "./media.repository";
import { coverLimits, type ImageLimits } from "../../core/media/verify-image";
const base = {
  eventId: z.string().min(1).max(160),
  assetId: z.uuid(),
  sourceKey: z.string().max(512),
  sourceVersionId: z
    .string()
    .min(1)
    .max(1024)
    .refine((v) => v !== "null"),
};
const resultSchema = z.discriminatedUnion("outcome", [
  z
    .object({
      ...base,
      outcome: z.literal("ready"),
      verifiedKey: z.string().max(512),
      checksum: z.string().regex(/^[a-f0-9]{64}$/),
      width: z.number().int().min(1),
      height: z.number().int().min(1),
      mime: z.enum(["image/png", "image/jpeg", "image/webp"]),
      sizeBytes: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      ...base,
      outcome: z.literal("rejected"),
      errorCode: z.string().min(1).max(64),
    })
    .strict(),
]);
@Injectable()
export class MediaResultConsumer {
  constructor(
    @Inject(MediaRepository) private readonly repo: MediaRepository,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(MediaPolicyReader) private readonly policies: MediaPolicyReader,
    @Inject(RetiredMediaService) private readonly retired: RetiredMediaService,
  ) {}
  async applyMediaResult(input: unknown) {
    const result = resultSchema.parse(input);

    const payloadHash = createHash("sha256")
      .update(
        JSON.stringify(
          Object.fromEntries(
            Object.entries(result).sort(([a], [b]) => a.localeCompare(b)),
          ),
        ),
      )
      .digest("hex");
    await this.repo.db.transaction(async (tx) => {
      const a = await this.repo.lock(tx, result.assetId);
      if (!a) {
        await this.retired.acceptResult(tx, result, payloadHash);
        return;
      }
      if (
        !a ||
        a.sourceKey !== result.sourceKey ||
        !["cover", "chapter_page", "avatar", "banner"].includes(a.purpose) ||
        !a.sourceKey.startsWith("staging/" + a.ownerId + "/" + a.id + "/")
      )
        throw new Error("Media result correlation failed");
      if (result.outcome === "ready") {
        const policy: ImageLimits =
          a.purpose === "chapter_page"
            ? await this.policies.byVersion(a.policyVersion!, tx)
            : a.purpose === "avatar"
              ? {
                  maxImageBytes: 2097152,
                  maxPixels: 20000000,
                  mimeTypes: ["image/jpeg", "image/png", "image/webp"],
                }
              : a.purpose === "banner"
                ? {
                    maxImageBytes: 5242880,
                    maxPixels: 20000000,
                    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
                  }
                : coverLimits;
        if (
          (policy.maxPixels !== undefined && result.width * result.height > policy.maxPixels) ||
          result.sizeBytes > policy.maxImageBytes ||
          a.declaredSize > policy.maxImageBytes ||
          !policy.mimeTypes.includes(result.mime)
        )
          throw new Error("Image result violates frozen media policy");
        const expected =
          "verified/" +
          a.id +
          "/" +
          createHash("sha256").update(result.sourceVersionId).digest("hex") +
          (result.mime === "image/png"
            ? ".png"
            : result.mime === "image/webp"
              ? ".webp"
              : ".jpg");
        if (result.verifiedKey !== expected)
          throw new Error("Invalid verified object key");
      }
      const previous = await tx.mediaReceipt.findUnique({
        where: { eventId: result.eventId },
      });
      if (previous && previous.payloadHash !== payloadHash)
        throw new Error("Conflicting verification receipt");
      const discarded =
        a.state !== "pending" &&
        (a.sourceVersionId !== result.sourceVersionId ||
          a.state !== "ready" ||
          (result.outcome === "ready" &&
            a.verifiedObjectKey !== result.verifiedKey));
      if (discarded) {
        const where = {
          assetId_sourceVersionId: {
            assetId: a.id,
            sourceVersionId: result.sourceVersionId,
          },
        };
        const existing = await tx.mediaDiscardedVersion.findUnique({ where });
        const verifiedObjectKey =
          result.outcome === "ready"
            ? result.verifiedKey
            : existing?.verifiedObjectKey;
        await tx.mediaDiscardedVersion.upsert({
          where,
          create: {
            assetId: a.id,
            sourceVersionId: result.sourceVersionId,
            sourceKey: a.sourceKey,
            verifiedObjectKey,
            createdAt: this.clock.now(),
          },
          update: {
            verifiedObjectKey,
            ...(existing?.deletedAt || existing?.deleteLeaseUntil
              ? {
                  deletedAt: null,
                  deleteLeaseUntil: null,
                  createdAt: this.clock.now(),
                }
              : {}),
          },
        });
      }
      if (previous) return;
      if (
        a.state === "pending" &&
        (!a.sourceVersionId || a.sourceVersionId === result.sourceVersionId)
      )
        await tx.mediaAsset.update({
          where: { id: a.id },
          data:
            result.outcome === "ready"
              ? {
                  state: "ready",
                  sourceVersionId: result.sourceVersionId,
                  verifiedObjectKey: result.verifiedKey,
                  checksum: result.checksum,
                  width: result.width,
                  height: result.height,
                  mime: result.mime,
                  sizeBytes: result.sizeBytes,
                  readyAt: this.clock.now(),
                  reconciledAt: this.clock.now(),
                }
              : {
                  state: "rejected",
                  sourceVersionId: result.sourceVersionId,
                  errorCode: result.errorCode,
                  reconciledAt: this.clock.now(),
                },
        });
      await tx.mediaReceipt.create({
        data: { eventId: result.eventId, assetId: a.id, payloadHash },
      });
    });
  }
  async processMessage(body: string, ack: () => Promise<void>) {
    await this.applyMediaResult(JSON.parse(body));
    await ack();
  }
}
