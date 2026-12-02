import { Injectable } from "@nestjs/common";
import type { DbTx } from "../../core/database/database.service";
import type {
  RankingSnapshot,
  RankedCandidate,
} from "../../shared/contracts/rankings";
@Injectable()
export class RankingSnapshotRepository {
  async consumeQuota(tx: DbTx, userId: string, now: Date): Promise<boolean> {
    const minute = new Date(Math.floor(now.getTime() / 60000) * 60000);
    const rows = await tx.$queryRaw<
      { amount: number }[]
    >`INSERT INTO ranking_snapshot_rate_buckets(requester_id,bucket_at,amount) VALUES(${userId}::uuid,${minute},1) ON CONFLICT(requester_id,bucket_at) DO UPDATE SET amount=ranking_snapshot_rate_buckets.amount+1 WHERE ranking_snapshot_rate_buckets.amount<6 RETURNING amount`;
    return rows.length > 0;
  }
  async insert(
    tx: DbTx,
    s: RankingSnapshot,
    tokenHash: string,
    rows: RankedCandidate[],
  ): Promise<void> {
    await tx.rankingSnapshot.create({
      data: {
        id: s.id,
        tokenHash,
        requesterId: s.requesterId,
        board: s.board,
        period: s.period,
        mode: s.mode ?? null,
        periodStart: s.window.start,
        periodEnd: s.window.end,
        asOf: s.asOf,
        expiresAt: s.expiresAt,
        state: s.state,
        availableFrom: s.availableFrom ?? null,
      },
    });
    for (let i = 0; i < rows.length; i += 500)
      await tx.rankingSnapshotRow.createMany({
        data: rows
          .slice(i, i + 500)
          .map((r) => ({
            snapshotId: s.id,
            rank: r.rank,
            entityId: r.entityId,
            entityKind: s.board === "works" ? "series" : "person",
            score: r.score,
          })),
      });
  }
}
