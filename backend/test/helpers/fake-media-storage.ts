import { randomUUID } from "node:crypto";
import { ImageInputTooLarge } from "../../src/core/storage/media-storage";
import type {
  MediaStorage,
  UploadAsset,
} from "../../src/core/storage/media-storage";
export class FakeMediaStorage implements MediaStorage {
  requeued: { key: string; versionId: string }[] = [];
  objects = new Map<string, Uint8Array>();
  grants: UploadAsset[] = [];
  deleted: string[] = [];
  failSign = false;
  failDelete = false;
  async createUpload(a: UploadAsset) {
    this.grants.push(a);
    return {
      assetId: a.id,
      url: "https://staging.test",
      fields: { key: a.key, "Content-Type": a.mime },
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    };
  }
  async readVersion(key: string, version: string, maxBytes = 5242880) {
    const b = this.objects.get(key + "@" + version);
    if (!b) throw new Error("Not found");
    if (b.length > maxBytes) throw new ImageInputTooLarge();
    return b;
  }
  async writeStaging(key: string, bytes: Uint8Array) {
    const version = randomUUID();
    this.objects.set(key + "@" + version, bytes);
    return version;
  }
  async writeVerified(key: string, bytes: Uint8Array) {
    if (this.objects.has(key)) throw new Error("Immutable object exists");
    this.objects.set(key, bytes);
  }
  async deleteVersion(key: string, version?: string) {
    if (this.failDelete) throw new Error("Test deletion failure");
    this.deleted.push(key);
    this.objects.delete(version ? key + "@" + version : key);
  }
  async signAccess(key: string, expiresAt: Date) {
    if (this.failSign) throw new Error("Test signer failure");
    return "https://covers.test/" + key + "?expires=" + expiresAt.getTime();
  }
  async listSourceVersions(key: string) {
    return [...this.objects.keys()]
      .filter((k) => k.startsWith(key + "@"))
      .map((k) => k.slice(key.length + 1));
  }
  async requeueVerification(key: string, versionId: string) {
    this.requeued.push({ key, versionId });
  }
}
