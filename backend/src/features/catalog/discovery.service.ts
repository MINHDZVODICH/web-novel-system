import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { DatabaseService } from "../../core/database/database.service";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { DiscoveryRepository } from "./discovery.repository";
import { PublicWorkMapper, publicNumber } from "./public-work.mapper";
import { CatalogPublicMetricsWriter } from "./public-metrics-writer";
import { publicEligibility } from "../../shared/policies/public-work";
import {
  parseDiscoveryQuery,
  parseSuggestions,
  type DiscoveryQuery,
} from "./discovery.dto";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
@Injectable()
export class DiscoveryService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(DiscoveryRepository) private repo: DiscoveryRepository,
    @Inject(PublicWorkMapper) private mapper: PublicWorkMapper,
    @Inject(CatalogPublicMetricsWriter)
    private metrics: CatalogPublicMetricsWriter,
    @Inject(CLOCK) private clock: Clock,
  ) {}
  async search(raw: unknown) {
    return this.query(parseDiscoveryQuery(raw));
  }
  async query(q: DiscoveryQuery, asOf = this.clock.now()) {
    return (await this.queryMany([q], asOf))[0];
  }
  async queryMany(queries: DiscoveryQuery[], asOf = this.clock.now()) {
    const cutoff = new Date(Math.floor(asOf.getTime() / 60000) * 60000);
    const results = await this.db.client.$transaction(
      async (tx) => {
        const results = [];
        for (const q of queries) {
          const found = await this.repo.search(tx, q, cutoff);
          results.push({
            ...found,
            rows: await this.repo.sources(tx, found.ids),
          });
        }
        return results;
      },
      { isolationLevel: "RepeatableRead", timeout: 10000 },
    );
    const distinctRows = [
      ...new Map(results.flatMap((r) => r.rows).map((r) => [r.id, r])).values(),
    ];
    const mappedOnce = await this.mapper.mapMany(distinctRows);
    const byId = new Map(mappedOnce.map((r) => [r.id, r]));
    const mapped = results.map((r) =>
      r.ids.flatMap((id) => {
        const row = byId.get(id);
        return row ? [row] : [];
      }),
    );
    const revalidated = await this.db.client.$transaction(
      async (tx) => {
        const queriesNow = [];
        for (let i = 0; i < queries.length; i++) {
          const found = await this.repo.search(tx, queries[i], cutoff);
          const ids = await this.repo.current(
            tx,
            results[i].ids,
            queries[i].contentMode,
          );
          queriesNow.push({
            total: found.total,
            allowed: new Set(ids.map((r) => r.id)),
          });
        }
        const stats = await this.repo.statistics(tx, [
          ...new Set(distinctRows.map((r) => r.ownerId)),
        ]);
        return { queriesNow, stats };
      },
      { isolationLevel: "RepeatableRead", timeout: 10000 },
    );
    return results.map((r, i) => ({
      items: mapped[i]
        .filter((w) => revalidated.queriesNow[i].allowed.has(w.id))
        .map((w) => this.mapper.refreshStatistics(w, revalidated.stats)),
      total: publicNumber(revalidated.queriesNow[i].total),
      page: queries[i].page,
      limit: queries[i].limit,
      ...(queries[i].seed ? { seed: queries[i].seed } : {}),
      asOf: asOf.toISOString(),
    }));
  }

  async suggestions(raw: unknown) {
    const q = parseSuggestions(raw);
    if (!q.q) return [];
    return (await this.search({ ...q, limit: 8 })).items;
  }
  async resolve(
    selector: { id: string } | { medium: string; slug: string },
    mode: "safe" | "all",
  ) {
    const rows = await this.db.client.$transaction(
      async (tx) => {
        const id = await this.repo.resolve(tx, selector, mode);
        return id ? this.repo.sources(tx, [id]) : [];
      },
      { isolationLevel: "RepeatableRead" },
    );
    if (!rows.length) throw new ApiFailure(404, "WORK_404", "Story not found.");
    const [mapped] = await this.mapper.mapMany(rows);
    const state = await this.db.client.$transaction(
      async (tx) => {
        const allowed = await this.repo.current(tx, [mapped.id], mode);
        return {
          allowed: allowed.length > 0,
          stats: await this.repo.statistics(tx, [mapped.owner.id]),
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
    if (!state.allowed)
      throw new ApiFailure(404, "WORK_404", "Story not found.");
    return this.mapper.refreshStatistics(mapped, state.stats);
  }

  async recordVisitView(workId: string) {
    const now = this.clock.now();
    const day = now.toISOString().slice(0, 10);
    return this.db.transaction(async (tx) => {
      const [work] = await tx.$queryRaw<{ id: string; ownerId: string }[]>(
        Prisma.sql`SELECT w.id, w.owner_id AS "ownerId" FROM works w WHERE w.id = ${workId}::uuid AND ${publicEligibility("w", "all")}`,
      );
      if (!work) {
        throw new ApiFailure(404, "WORK_404", "Story not found.");
      }
      await this.metrics.recordEligibleView(tx, work.id, now);
      await tx.$executeRaw`INSERT INTO actor_daily_achievements(account_id, day, reader_completed_count, author_view_count) VALUES(${work.ownerId}::uuid, ${day}::date, 0, 1) ON CONFLICT(account_id, day) DO UPDATE SET author_view_count = actor_daily_achievements.author_view_count + 1`;
      const [row] = await tx.$queryRaw<{ views: bigint; bookmarks: bigint }[]>(
        Prisma.sql`SELECT COALESCE(view_count, 0) AS views, COALESCE(bookmark_count, 0) AS bookmarks FROM public_work_metrics WHERE work_id = ${work.id}::uuid`,
      );
      return {
        workId: work.id,
        viewCount: publicNumber(row?.views ?? 0n),
        bookmarkCount: publicNumber(row?.bookmarks ?? 0n),
      };
    });
  }
}
