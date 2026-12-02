import type { ArchiveStorage } from "../../src/core/storage/archive-storage";
export class FakeArchiveStorage implements ArchiveStorage {
  objects = new Map<string, Uint8Array>();
  created = new Map<string, Date>();
  deleted: string[] = [];
  async createUpload(i: { id: string; key: string; sizeBytes: number }) {
    return {
      method: "POST" as const,
      url: "https://archives.test",
      fields: { key: i.key, "Content-Type": "application/zip" },
    };
  }
  put(key: string, bytes: Uint8Array, version = "v1", createdAt = new Date()) {
    this.objects.set(key + "@" + version, bytes.slice());
    this.created.set(key + "@" + version, createdAt);
  }
  async listSourceVersions(key: string) {
    return [...this.created.entries()]
      .filter(([k]) => k.startsWith(key + "@"))
      .map(([k, createdAt]) => ({
        versionId: k.slice(key.length + 1),
        createdAt,
      }))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }
  async *openVersionStream(key: string, versionId: string, maxBytes: number) {
    const bytes = this.objects.get(key + "@" + versionId);
    if (!bytes) throw new Error("Source not found");
    for (let i = 0; i < bytes.length; i += 37) yield bytes.subarray(i, i + 37);
  }
  async deleteVersion(key: string, versionId: string) {
    this.deleted.push(key + "@" + versionId);
    this.objects.delete(key + "@" + versionId);
    this.created.delete(key + "@" + versionId);
  }
}
