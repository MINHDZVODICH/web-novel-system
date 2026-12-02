import type { components } from "./generated";
import type { Principal } from "./auth";
export type MediaAsset = components["schemas"]["MediaAsset"];
export type ReadyCover = Readonly<{
  assetId: string;
  checksum: string;
  width: number;
  height: number;
}>;
export interface MediaVisibility {
  canReadAsset(principal: Principal | null, assetId: string): Promise<boolean>;
}
export const MEDIA_ACCESS = Symbol("MediaAccess");
export const MEDIA_VISIBILITY = Symbol("MediaVisibility");
// Catalog attachment port uses the real DbTx after Prisma generation in A1.
import type { DbTx } from "../../core/database/database.service";
export interface MediaAccess {
  replaceCover(
    tx: DbTx,
    workId: string,
    ownerId: string,
    oldCoverId: string,
    newCoverId: string,
  ): Promise<void>;
  lockReadyCover(
    tx: DbTx,
    ownerId: string,
    assetId: string,
  ): Promise<ReadyCover>;
  attachCover(tx: DbTx, workId: string, assetId: string): Promise<void>;
}

export interface MediaUrlAccess {
  access(
    p: Principal | null,
    id: string,
  ): Promise<{ url: string; expiresAt: string }>;
}
export const MEDIA_URL_ACCESS = Symbol("MediaUrlAccess");
