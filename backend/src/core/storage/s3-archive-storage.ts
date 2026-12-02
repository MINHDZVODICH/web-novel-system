import {
  S3Client,
  GetObjectCommand,
  DeleteObjectCommand,
  ListObjectVersionsCommand,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import type { AppConfig } from "../../config/env";
import {
  ArchiveInputTooLarge,
  type ArchiveStorage,
  type ArchiveUploadInput,
} from "./archive-storage";
export class S3ArchiveStorage implements ArchiveStorage {
  private readonly client: S3Client;
  constructor(
    private readonly config: AppConfig,
    client?: S3Client,
  ) {
    this.client =
      client ?? new S3Client({ region: config.awsRegion, maxAttempts: 2 });
  }
  private bucket() {
    if (!this.config.mediaBucket)
      throw new Error("Archive storage is unavailable");
    return this.config.mediaBucket;
  }
  private key(key: string) {
    if (!/^archives\/[a-f0-9-]{36}\/[a-f0-9-]{36}\/source\.zip$/.test(key))
      throw new Error("Invalid archive key");
    return key;
  }
  async createUpload(i: ArchiveUploadInput) {
    const grant = await createPresignedPost(this.client, {
      Bucket: this.bucket(),
      Key: this.key(i.key),
      Expires: 300,
      Fields: { "Content-Type": "application/zip" },
      Conditions: [
        ["eq", "$key", i.key],
        ["eq", "$Content-Type", "application/zip"],
        ["content-length-range", i.sizeBytes, i.sizeBytes],
      ],
    });
    return { method: "POST" as const, ...grant };
  }
  async listSourceVersions(key: string) {
    const r = await this.client.send(
      new ListObjectVersionsCommand({
        Bucket: this.bucket(),
        Prefix: this.key(key),
      }),
    );
    if (r.IsTruncated)
      throw new Error("Archive version history exceeds reconciliation limits");
    return (r.Versions ?? [])
      .filter((v) => v.Key === key && v.VersionId && v.VersionId !== "null")
      .map((v) => ({
        versionId: v.VersionId!,
        createdAt: v.LastModified ?? new Date(0),
      }))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async *openVersionStream(key: string, versionId: string, maxBytes: number) {
    if (!versionId || versionId === "null")
      throw new Error("An exact archive version is required");
    const r = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket(),
        Key: this.key(key),
        VersionId: versionId,
      }),
    );
    if (!r.Body) throw new Error("Archive source is unavailable");
    if (r.ContentLength !== undefined && r.ContentLength > maxBytes) {
      (r.Body as { destroy?: () => void }).destroy?.();
      throw new ArchiveInputTooLarge("Compressed ZIP exceeds the size limit.");
    }
    let total = 0;
    for await (const part of r.Body as AsyncIterable<Uint8Array>) {
      total += part.length;
      if (total > maxBytes)
        throw new ArchiveInputTooLarge(
          "Compressed ZIP exceeds the size limit.",
        );
      yield part;
    }
  }
  async deleteVersion(key: string, versionId: string) {
    if (!versionId || versionId === "null")
      throw new Error("An exact archive version is required");
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket(),
        Key: this.key(key),
        VersionId: versionId,
      }),
    );
  }
}
