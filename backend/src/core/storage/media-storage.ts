export type UploadAsset = {
  id: string;
  ownerId: string;
  key: string;
  mime: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
};
export type UploadGrant = {
  assetId: string;
  url: string;
  fields: Record<string, string>;
  expiresAt: string;
};
export interface MediaStorage {
  createUpload(asset: UploadAsset): Promise<UploadGrant>;
  readVersion(
    key: string,
    versionId: string,
    maxBytes?: number,
  ): Promise<Uint8Array>;
  writeVerified(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ): Promise<void>;
  writeStaging(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ): Promise<string>;
  deleteVersion(key: string, versionId?: string): Promise<void>;
  signAccess(verifiedKey: string, expiresAt: Date): Promise<string>;
}
export const MEDIA_STORAGE = Symbol("MediaStorage");

export interface MediaReconciliation {
  listSourceVersions(key: string): Promise<string[]>;
  requeueVerification(key: string, versionId: string): Promise<void>;
}
export const MEDIA_RECONCILIATION = Symbol("MediaReconciliation");

export class ImageInputTooLarge extends Error {}
