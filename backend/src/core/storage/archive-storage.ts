export type ArchiveUploadInput = { id: string; key: string; sizeBytes: number };
export type ArchiveUpload = {
  method: "POST";
  url: string;
  fields: Record<string, string>;
};
export interface ArchiveStorage {
  createUpload(input: ArchiveUploadInput): Promise<ArchiveUpload>;
  listSourceVersions(
    key: string,
  ): Promise<{ versionId: string; createdAt: Date }[]>;
  openVersionStream(
    key: string,
    versionId: string,
    maxBytes: number,
  ): AsyncIterable<Uint8Array>;
  deleteVersion(key: string, versionId: string): Promise<void>;
}
export class ArchiveInputTooLarge extends Error {}
export const ARCHIVE_STORAGE = Symbol("ArchiveStorage");
