import { createHash } from "node:crypto";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { S3MediaStorage } from "../../src/core/storage/s3-media-storage";
import type { MediaStorage } from "../../src/core/storage/media-storage";
import type { AppConfig } from "../../src/config/env";
import { ImageInputTooLarge } from "../../src/core/storage/media-storage";
import { coverLimits, verifyImage, InvalidCover } from "./verify-image";
import type { MediaVerificationResult, S3ObjectEvent } from "./event-types";
export function verifiedKey(assetId: string, versionId: string, mime: string) {
  return (
    "verified/" +
    assetId +
    "/" +
    createHash("sha256").update(versionId).digest("hex") +
    (mime === "image/png" ? ".png" : mime === "image/webp" ? ".webp" : ".jpg")
  );
}
export function createObjectHandler(
  storage: MediaStorage,
  emit: (result: MediaVerificationResult) => Promise<void>,
) {
  return async (event: S3ObjectEvent) => {
    for (const record of event.Records) {
      const sourceKey = decodeURIComponent(
          record.s3.object.key.replace(/\+/g, " "),
        ),
        sourceVersionId = record.s3.object.versionId;
      const match =
        /^staging\/([a-f0-9-]{36})\/([a-f0-9-]{36})\/(?:(avatar|banner|cover)\/|(?:page-(\d+)-(\d+)-(\d+)\/))?upload$/.exec(
          sourceKey,
        );
      if (!match || !sourceVersionId || sourceVersionId === "null")
        throw new Error("An exact versioned staging upload is required");
      const base = {
        eventId: createHash("sha256")
          .update(sourceKey + "@" + sourceVersionId)
          .digest("hex"),
        assetId: match[2],
        sourceKey,
        sourceVersionId,
      };
      const isPage = !!match[4];
      const kind = match[3] || (isPage ? "chapter_page" : "cover");
      if (isPage || kind === "chapter_page") {
        await emit({
          ...base,
          outcome: "rejected",
          errorCode: "RETIRED_PURPOSE",
        });
        continue;
      }
      const limits = kind === "cover"
        ? coverLimits
        : {
            maxImageBytes: kind === "avatar" ? 2097152 : 5242880,
            maxPixels: 20000000,
            mimeTypes: ["image/jpeg", "image/png", "image/webp"],
          };
      let result: MediaVerificationResult;
      try {
        const bytes = await storage.readVersion(
          sourceKey,
          sourceVersionId,
          limits.maxImageBytes,
        );
        const verified = await verifyImage(bytes, limits);
        const key = verifiedKey(base.assetId, sourceVersionId, verified.mime);
        await storage.writeVerified(key, verified.bytes, verified.mime);
        result = {
          ...base,
          outcome: "ready",
          verifiedKey: key,
          checksum: verified.checksum,
          width: verified.width,
          height: verified.height,
          mime: verified.mime,
          sizeBytes: verified.bytes.length,
        };
      } catch (error) {
        if (
          !(error instanceof InvalidCover) &&
          !(error instanceof ImageInputTooLarge)
        )
          throw error;
        result = {
          ...base,
          outcome: "rejected",
          errorCode: isPage
            ? "INVALID_CHAPTER_PAGE"
            : kind === "avatar"
              ? "INVALID_AVATAR"
              : kind === "banner"
                ? "INVALID_BANNER"
                : "INVALID_COVER",
        };
      }
      await emit(result);
    }
  };
}
const sqs = new SQSClient({ maxAttempts: 2 });
export async function handler(event: {
  Records: { messageId: string; body: string }[];
}) {
  if (!process.env.S3_MEDIA_BUCKET || !process.env.MEDIA_RESULT_QUEUE_URL)
    throw new Error("Media verifier configuration is missing");
  const storage = new S3MediaStorage({
    awsRegion: process.env.AWS_REGION,
    mediaBucket: process.env.S3_MEDIA_BUCKET,
  } as AppConfig);
  const handle = createObjectHandler(storage, async (result) => {
    await sqs.send(
      new SendMessageCommand({
        QueueUrl: process.env.MEDIA_RESULT_QUEUE_URL,
        MessageBody: JSON.stringify(result),
      }),
    );
  });
  const batchItemFailures: { itemIdentifier: string }[] = [];
  for (const record of event.Records) {
    try {
      const payload = JSON.parse(record.body);
      if (payload.Event === "s3:TestEvent") continue;
      await handle(payload);
    } catch {
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
}
