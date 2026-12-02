import type { DbTx } from "../../core/database/database.service";
export interface Retirement {
  pageIds: string[];
  coverIds: string[];
}
export interface WorkDeletionMedia {
  retire(tx: DbTx, workIds: string[]): Promise<Retirement>;
  purge(tx: DbTx, assetIds: string[]): Promise<void>;
}
export const WORK_DELETION_MEDIA = Symbol("WorkDeletionMedia");
