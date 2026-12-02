import { Inject, Injectable, Logger } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import {
  PUBLIC_METRICS_WRITE,
  type PublicMetricsWrite,
} from "../../shared/contracts/public-metrics";
import {
  PUBLIC_READER_ACCESS,
  type PublicReaderAccess,
} from "../../shared/contracts/reader-access";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
@Injectable()
export class RatingRefreshWorker {
  private readonly logger = new Logger(RatingRefreshWorker.name);
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(PUBLIC_METRICS_WRITE) private readonly metrics: PublicMetricsWrite,
    @Inject(PUBLIC_READER_ACCESS) private readonly works: PublicReaderAccess,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}
  async refresh(row: { workId: string; generation: bigint }): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      if (!(await this.works.lockExisting(tx, row.workId))) return false;
      const [s] = await tx.$queryRaw<
        { sum: bigint; count: bigint }[]
      >`SELECT COALESCE(sum(rating_tenths),0)::bigint AS sum,count(*)::bigint AS count FROM user_work_states WHERE work_id=${row.workId}::uuid AND bookmarked AND rating_tenths IS NOT NULL`;
      return this.metrics.replaceRating(tx, row.workId, row.generation, {
        sumTenths: s.sum,
        count: s.count,
        asOf: this.clock.now(),
      });
    });
  }
  async runOnce({ limit = 100 }: { limit?: number } = {}): Promise<{
    refreshed: number;
    stale: number;
  }> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 1000)
      throw new Error("Invalid rating refresh limit");
    return this.process(await this.metrics.dirtyRatings(limit));
  }
  async runCycle({ batchSize = 100 }: { batchSize?: number } = {}) {
    if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > 1000)
      throw new RangeError("batchSize must be 1..1000");
    let after: string | undefined;
    const result = { refreshed: 0, stale: 0 };
    for (;;) {
      const rows = await this.metrics.dirtyRatings(batchSize, after);
      if (!rows.length) break;
      const done = await this.process(rows);
      result.refreshed += done.refreshed;
      result.stale += done.stale;
      after = rows[rows.length - 1].workId;
      if (rows.length < batchSize) break;
    }
    return result;
  }
  private async process(rows: { workId: string; generation: bigint }[]) {
    let refreshed = 0,
      stale = 0;
    for (const row of rows) {
      try {
        if (await this.refresh(row)) refreshed++;
        else stale++;
      } catch {
        stale++;
        this.logger.error({
          message: "Rating refresh failed",
          workId: row.workId,
        });
      }
    }
    return { refreshed, stale };
  }
}
