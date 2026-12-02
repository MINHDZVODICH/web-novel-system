import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import type {
  ReadingRankingStatistics,
  RankingWindow,
  RankingScore,
} from "../../shared/contracts/rankings";
@Injectable()
export class ReadingRankingStatisticsReader implements ReadingRankingStatistics {
  async accountScores(
    tx: DbTx,
    board: "readers" | "authors",
    window: RankingWindow,
  ): Promise<RankingScore[]> {
    const column = Prisma.raw(
      board === "readers" ? "reader_completed_count" : "author_view_count",
    );
    const rows = await tx.$queryRaw<{ entityId: string; score: string }[]>(
      Prisma.sql`SELECT account_id AS "entityId",SUM(${column})::text AS score FROM actor_daily_achievements WHERE day>=${window.start.toISOString().slice(0, 10)}::date AND day<${window.end.toISOString().slice(0, 10)}::date GROUP BY account_id HAVING SUM(${column})>0`,
    );
    return rows.map((r) => ({ entityId: r.entityId, score: BigInt(r.score) }));
  }
}
