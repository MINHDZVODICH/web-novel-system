import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { DbTx } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import {
  RANKING_PEOPLE_ACCESS,
  CATALOG_RANKING_ACCESS,
  type RankingPeopleAccess,
  type CatalogRankingAccess,
  type RankingSnapshot,
  type RankingPerson,
  type RankingWork,
} from "../../shared/contracts/rankings";
export type CurrentRankingRow = {
  entityId: string;
  rank: bigint;
  score: bigint;
  person?: RankingPerson;
  work?: RankingWork;
};
export type RankingPageSelection = {
  top: CurrentRankingRow | null;
  items: CurrentRankingRow[];
  lastExaminedRank: bigint;
  hasNext: boolean;
  total: bigint;
  checkedAt: Date;
  owners: Map<string, RankingPerson>;
};
export function personName(person: RankingPerson, board: string) {
  return (
    (board === "authors" ? person.penName : null) ||
    person.displayName ||
    person.username
  );
}
@Injectable()
export class RankingPageRepository {
  constructor(
    @Inject(RANKING_PEOPLE_ACCESS) private people: RankingPeopleAccess,
    @Inject(CATALOG_RANKING_ACCESS) private works: CatalogRankingAccess,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async select(
    tx: DbTx,
    s: RankingSnapshot,
    q: string,
    afterRank: bigint,
    limit: number,
    throughRank?: bigint,
  ): Promise<RankingPageSelection> {
    const rows = await tx.rankingSnapshotRow.findMany({
      where: { snapshotId: s.id },
      orderBy: { rank: "asc" },
      select: { entityId: true, rank: true, score: true },
    });
    const ids = rows.map((r) => r.entityId),
      current =
        s.board === "works"
          ? await this.works.current(tx, ids, s.mode!)
          : await this.people.current(tx, ids),
      byId = new Map(current.map((x) => [x.id, x]));
    const eligible: CurrentRankingRow[] = rows.flatMap((row) => {
      const item = byId.get(row.entityId);
      return item
        ? [
            {
              ...row,
              ...(s.board === "works"
                ? { work: item as RankingWork }
                : { person: item as RankingPerson }),
            },
          ]
        : [];
    });
    let matches = eligible;
    if (q && eligible.length) {
      const names = eligible.map((x) => ({
        id: x.entityId,
        name: x.work?.title ?? personName(x.person!, s.board),
        username: x.person?.username ?? "",
      }));
      const pattern = "%" + q.replace(/[\\%_]/g, "\\$&") + "%";
      const found = await tx.$queryRaw<{ id: string }[]>(
        Prisma.sql`SELECT n.id FROM jsonb_to_recordset(${JSON.stringify(names)}::jsonb) AS n(id text,name text,username text) WHERE n.name ILIKE ${pattern} OR n.username ILIKE ${pattern}`,
      );
      const included = new Set(found.map((x) => x.id));
      matches = eligible.filter((r) => included.has(r.entityId));
    }
    const remaining = matches.filter((r) => r.rank > afterRank),
      items = remaining
        .filter((r) => throughRank === undefined || r.rank <= throughRank)
        .slice(0, limit);
    // New matches can appear inside the original scan window while covers
    // are prepared. A full page must resume after its last returned row,
    // otherwise newly matching rows truncated by limit would be skipped.
    const boundary =
      items.length === limit
        ? items.at(-1)!.rank
        : (throughRank ?? items.at(-1)?.rank ?? afterRank);
    const selected = [...(eligible[0] ? [eligible[0]] : []), ...items];
    const owners =
      s.board === "works"
        ? await this.people.current(
            tx,
            selected.flatMap((r) => (r.work ? [r.work.ownerId] : [])),
          )
        : [];
    return {
      top: eligible[0] ?? null,
      items,
      lastExaminedRank: boundary,
      hasNext: remaining.some((r) => r.rank > boundary),
      total: BigInt(matches.length),
      checkedAt: this.clock.now(),
      owners: new Map(owners.map((p) => [p.id, p])),
    };
  }
}
