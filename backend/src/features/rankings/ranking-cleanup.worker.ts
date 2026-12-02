import { Inject, Injectable } from "@nestjs/common";
import { DatabaseService } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
@Injectable()
export class RankingCleanupWorker {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async runOnce({ limit = 500 }: { limit?: number } = {}): Promise<{
    snapshotsRemoved: number;
    quotaBucketsRemoved: number;
  }> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500)
      throw new RangeError("limit must be1..500");
    const now = this.clock.now(),
      before = new Date(now.getTime() - 86400000),
      quotaCutoff = new Date(now);
    quotaCutoff.setUTCHours(0, 0, 0, 0);
    quotaCutoff.setUTCDate(quotaCutoff.getUTCDate() - 2);
    return this.db.transaction(async (tx) => {
      const [lease] = await tx.$queryRaw<
        { ok: boolean }[]
      >`SELECT pg_try_advisory_xact_lock(hashtextextended('rankings:cleanup',0)) AS ok`;
      if (!lease.ok) return { snapshotsRemoved: 0, quotaBucketsRemoved: 0 };
      const snapshotsRemoved =
        await tx.$executeRaw`DELETE FROM ranking_snapshots WHERE id IN(SELECT id FROM ranking_snapshots WHERE expires_at<${before} ORDER BY expires_at,id LIMIT ${limit} FOR UPDATE SKIP LOCKED)`;
      const quotaBucketsRemoved =
        await tx.$executeRaw`DELETE FROM ranking_snapshot_rate_buckets WHERE ctid IN(SELECT ctid FROM ranking_snapshot_rate_buckets WHERE bucket_at<${quotaCutoff} ORDER BY bucket_at,requester_id LIMIT ${limit} FOR UPDATE SKIP LOCKED)`;
      return { snapshotsRemoved, quotaBucketsRemoved };
    });
  }
}
