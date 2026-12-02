import type { DbTx } from "../../core/database/database.service";
export interface PublicMetricsWrite {
  recordEligibleView(tx: DbTx, id: string, at: Date): Promise<void>;
  bookmarkDelta(tx: DbTx, id: string, delta: -1 | 1): Promise<void>;
  markRatingDirty(tx: DbTx, id: string, at: Date): Promise<void>;
  dirtyRatings(
    limit: number,
    afterWorkId?: string,
  ): Promise<{ workId: string; generation: bigint }[]>;
  replaceRating(
    tx: DbTx,
    id: string,
    generation: bigint,
    s: { sumTenths: bigint; count: bigint; asOf: Date },
  ): Promise<boolean>;
}
export const PUBLIC_METRICS_WRITE = Symbol("PublicMetricsWrite");
