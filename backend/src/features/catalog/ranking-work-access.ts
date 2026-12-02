import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import type {
  CatalogRankingAccess,
  RankingWindow,
  RankingMode,
  RankingWork,
  RankingCandidate,
} from "../../shared/contracts/rankings";
import {
  MEDIA_URL_ACCESS,
  type MediaUrlAccess,
} from "../../shared/contracts/media";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { publicEligibility } from "../../shared/policies/public-work";
@Injectable()
export class CatalogRankingWorkAccess implements CatalogRankingAccess {
  constructor(@Inject(MEDIA_URL_ACCESS) private media: MediaUrlAccess) {}
  async workCandidates(
    tx: DbTx,
    window: RankingWindow,
    mode: RankingMode,
  ): Promise<RankingCandidate[]> {
    const rows = await tx.$queryRaw<
      { entityId: string; tieName: string; score: string }[]
    >(
      Prisma.sql`SELECT w.id AS "entityId",w.title AS "tieName",SUM(b.views)::text AS score FROM works w JOIN public_work_view_daily_buckets b ON b.work_id=w.id WHERE ${publicEligibility("w", mode)} AND b.day>=${window.start.toISOString().slice(0, 10)}::date AND b.day<${window.end.toISOString().slice(0, 10)}::date GROUP BY w.id,w.title HAVING SUM(b.views)>0`,
    );
    return rows.map((r) => ({ ...r, score: BigInt(r.score) }));
  }
  async coverageFrom(tx: DbTx, now: Date): Promise<Date> {
    const rows = await tx.$queryRaw<
      { full_from: Date }[]
    >`SELECT full_from FROM ranking_metric_coverage WHERE metric='work_daily_views'`;
    if (!rows[0])
      throw new ApiFailure(
        503,
        "RANKING_503",
        "Ranking data coverage is unavailable.",
      );
    const cutoff = new Date(now);
    cutoff.setUTCHours(0, 0, 0, 0);
    cutoff.setUTCDate(cutoff.getUTCDate() - 100);
    return new Date(Math.max(rows[0].full_from.getTime(), cutoff.getTime()));
  }
  async current(
    tx: DbTx,
    ids: string[],
    mode: RankingMode,
  ): Promise<RankingWork[]> {
    const result: RankingWork[] = [],
      unique = [...new Set(ids)];
    for (let i = 0; i < unique.length; i += 500)
      result.push(
        ...(await tx.$queryRaw<RankingWork[]>(
          Prisma.sql`SELECT w.id,w.title,w.medium,w.slug,w.cover_id AS "coverId",w.owner_id AS "ownerId" FROM works w WHERE w.id IN (${Prisma.join(unique.slice(i, i + 500).map((id) => Prisma.sql`${id}::uuid`))}) AND ${publicEligibility("w", mode)}`,
        )),
      );
    return result;
  }
  async cover(work: RankingWork): Promise<string | null> {
    try {
      return (await this.media.access(null, work.coverId)).url;
    } catch (e) {
      if (
        e instanceof ApiFailure &&
        ["MEDIA_404", "MEDIA_503"].includes(e.code)
      )
        return null;
      throw e;
    }
  }
}
