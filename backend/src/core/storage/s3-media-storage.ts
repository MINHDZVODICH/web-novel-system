import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectVersionsCommand,
} from "@aws-sdk/client-s3";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import type { AppConfig } from "../../config/env";
import { ImageInputTooLarge } from "./media-storage";
import type { MediaStorage, UploadAsset } from "./media-storage";
import { signMediaUrl } from "./cloudfront-signer";
export class S3MediaStorage implements MediaStorage {
  private readonly client: S3Client;
  constructor(
    private readonly config: AppConfig,
    client?: S3Client,
  ) {
    this.client =
      client || new S3Client({ region: config.awsRegion, maxAttempts: 2 });
  }
  private bucket() {
    if (!this.config.mediaBucket)
      throw new Error("Media storage is unavailable");
    return this.config.mediaBucket;
  }
  async createUpload(a: UploadAsset) {
    const upload = await createPresignedPost(this.client, {
      Bucket: this.bucket(),
      Key: a.key,
      Expires: 300,
      Fields: { "Content-Type": a.mime },
      Conditions: [
        ["eq", "$key", a.key],
        ["eq", "$Content-Type", a.mime],
        ["content-length-range", a.sizeBytes, a.sizeBytes],
      ],
    });
    return {
      assetId: a.id,
      ...upload,
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    };
  }
  async readVersion(key: string, versionId: string, maxBytes = 5242880) {
    if (!versionId || versionId === "null")
      throw new Error("A versioned object is required");
    const r = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        VersionId: versionId,
      }),
    );
    if (
      !r.Body ||
      r.ContentLength === undefined ||
      r.ContentLength > maxBytes
    ) {
      (r.Body as { destroy?: () => void } | undefined)?.destroy?.();
      throw new ImageInputTooLarge("Image exceeds upload limits");
    }
    const parts: Buffer[] = [];
    let count = 0;
    for await (const part of r.Body as AsyncIterable<Uint8Array>) {
      count += part.length;
      if (count > maxBytes)
        throw new ImageInputTooLarge("Image exceeds upload limits");
      parts.push(Buffer.from(part));
    }
    return Buffer.concat(parts);
  }
  async writeVerified(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ) {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket(),
          Key: key,
          Body: bytes,
          ContentType: mime,
          CacheControl: "private, max-age=300",
          IfNoneMatch: "*",
        }),
      );
    } catch (e) {
      if ((e as { name?: string }).name !== "PreconditionFailed") throw e;
    }
  }
  async writeStaging(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ) {
    if (!key.startsWith("staging/")) throw new Error("Invalid staging key");
    const r = await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket(),
        Key: key,
        Body: bytes,
        ContentType: mime,
      }),
    );
    if (!r.VersionId || r.VersionId === "null")
      throw new Error("An exact source version is required");
    return r.VersionId;
  }
  async deleteVersion(key: string, versionId?: string) {
    if (key.startsWith("staging/") && !versionId)
      throw new Error("Staging deletion requires an exact source version");
    if (versionId) {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket(),
          Key: key,
          VersionId: versionId,
        }),
      );
      return;
    }
    if (!key.startsWith("verified/"))
      throw new Error("Invalid deletion prefix");
    const objects = await this.client.send(
      new ListObjectVersionsCommand({ Bucket: this.bucket(), Prefix: key }),
    );
    if (objects.IsTruncated)
      throw new Error("Unexpected immutable object history");
    for (const v of [
      ...(objects.Versions || []),
      ...(objects.DeleteMarkers || []),
    ])
      if (v.Key === key && v.VersionId)
        await this.client.send(
          new DeleteObjectCommand({
            Bucket: this.bucket(),
            Key: key,
            VersionId: v.VersionId,
          }),
        );
  }
  async signAccess(key: string, expiresAt: Date) {
    return signMediaUrl(this.config, key, expiresAt);
  }
  async listSourceVersions(key: string) {
    if (!key.startsWith("staging/")) throw new Error("Invalid staging prefix");
    const result = await this.client.send(
      new ListObjectVersionsCommand({ Bucket: this.bucket(), Prefix: key }),
    );
    if (result.IsTruncated)
      throw new Error("Too many versions; operator reconciliation required");
    return (result.Versions || [])
      .filter((v) => v.Key === key && v.VersionId && v.VersionId !== "null")
      .sort(
        (a, b) =>
          (a.LastModified?.getTime() || 0) - (b.LastModified?.getTime() || 0),
      )
      .map((v) => v.VersionId!);
  }
  async requeueVerification(key: string, versionId: string) {
    if (!this.config.mediaVerifyQueueUrl)
      throw new Error("Verification queue is unavailable");
    const sqs = new SQSClient({
      region: this.config.awsRegion,
      maxAttempts: 2,
    });
    try {
      await sqs.send(
        new SendMessageCommand({
          QueueUrl: this.config.mediaVerifyQueueUrl,
          MessageBody: JSON.stringify({
            Records: [
              {
                eventName: "ObjectCreated:Post",
                s3: { object: { key: encodeURIComponent(key), versionId } },
              },
            ],
          }),
        }),
      );
    } finally {
      sqs.destroy();
    }
  }
}
