import type {
  RankingEntry,
  RankingPage,
} from "../../shared/contracts/rankings";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CatalogCacheService } from "../catalog/catalog-cache.service";
import { DatabaseService } from "../../core/database/database.service";
import type { Principal } from "../../shared/contracts/auth";
import {
  CATALOG_RANKING_ACCESS,
  type CatalogRankingAccess,
  type RankingBoard,
  type RankingSnapshot,
} from "../../shared/contracts/rankings";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { ApiResult } from "../../shared/interceptors/envelope.interceptor";
import { RankingSnapshotService } from "./ranking-snapshot.service";
import { RankingCursorCodec } from "./ranking-cursor";
import {
  RankingPageRepository,
  personName,
  type CurrentRankingRow,
  type RankingPageSelection,
} from "./ranking-page.repository";
import type { RankingQuery } from "./rankings.dto";
function safeNumber(n: bigint) {
  if (n < 0n || n > BigInt(Number.MAX_SAFE_INTEGER))
    throw new ApiFailure(503, "RANKING_503", "Ranking values are unavailable.");
  return Number(n);
}
const coverKey = (r: CurrentRankingRow) =>
  r.work ? r.work.id + ":" + r.work.coverId : null;
@Injectable()
export class RankingsService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(RankingSnapshotService) private snapshots: RankingSnapshotService,
    @Inject(RankingCursorCodec) private codec: RankingCursorCodec,
    @Inject(RankingPageRepository) private pages: RankingPageRepository,
    @Inject(CATALOG_RANKING_ACCESS) private works: CatalogRankingAccess,
    @Optional() @Inject(CatalogCacheService) private cache?: CatalogCacheService,
  ) {}
  async getBoard(
    p: Principal,
    board: RankingBoard,
    q: RankingQuery,
  ): Promise<RankingPage> {
    if (!q.cursor && !q.snapshot && this.cache) {
      const keyParts = `${p.userId}:${board}:${q.period}:${q.mode || "all"}:${q.q || ""}:${q.limit}`;
      const cached = await this.cache.wrapRankings<{
        data: RankingPage["data"];
        meta: Record<string, unknown>;
      }>(keyParts, async () => {
        const fresh = await this.computeBoard(p, board, q);
        return { data: fresh.data, meta: fresh.meta };
      });
      return new ApiResult(cached.data, cached.meta);
    }
    return this.computeBoard(p, board, q);
  }
  private async computeBoard(
    p: Principal,
    board: RankingBoard,
    q: RankingQuery,
  ): Promise<RankingPage> {
    this.codec.assertConfigured();
    const context = {
      board,
      period: q.period,
      ...(q.mode ? { mode: q.mode } : {}),
    };
    const token = q.snapshot ?? (await this.snapshots.create(p, context)).token;
    const read = (throughRank?: bigint) =>
      this.db.client.$transaction(
        async (tx) => {
          const snapshot = await this.snapshots.open(tx, p, token, context);
          const after = q.cursor
            ? this.codec.decode(q.cursor, {
                snapshotId: snapshot.id,
                q: q.q,
                limit: q.limit,
              }).afterRank
            : 0n;
          return {
            snapshot,
            selection: await this.pages.select(
              tx,
              snapshot,
              q.q,
              after,
              q.limit,
              throughRank,
            ),
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
          maxWait: 5000,
          timeout: 10000,
        },
      );
    let current = await read();
    const boundary = current.selection.lastExaminedRank,
      covers = new Map<string, string | null>();
    for (let attempt = 0; attempt < 2; attempt++) {
      const preparing = new Map<string, CurrentRankingRow>();
      for (const row of [
        ...(current.selection.top ? [current.selection.top] : []),
        ...current.selection.items,
      ]) {
        const key = coverKey(row);
        if (key && !covers.has(key)) preparing.set(key, row);
      }
      await Promise.all(
        [...preparing].map(async ([key, row]) =>
          covers.set(key, await this.works.cover(row.work!)),
        ),
      );
      const final = await read(boundary);
      const all = [
        ...(final.selection.top ? [final.selection.top] : []),
        ...final.selection.items,
      ];
      if (
        all.every((row) => {
          const key = coverKey(row);
          return !key || covers.has(key);
        })
      )
        return this.response(final.snapshot, final.selection, token, q, covers);
      current = final;
    }
    throw new ApiFailure(
      503,
      "RANKING_503",
      "Leaderboard entries changed while loading. Please try again.",
    );
  }
  private response(
    s: RankingSnapshot,
    page: RankingPageSelection,
    token: string,
    q: RankingQuery,
    covers: Map<string, string | null>,
  ) {
    const href = (username: string) => "/u/" + encodeURIComponent(username);
    const entry = (r: CurrentRankingRow): RankingEntry => {
      const base = {
        id: r.entityId,
        rank: safeNumber(r.rank),
        score: r.score.toString(),
      };
      if (r.person)
        return {
          ...base,
          kind: "person" as const,
          metric:
            s.board === "readers" ? "readerCompletedChapters" : "authorViews",
          username: r.person.username,
          name: personName(r.person, s.board),
          avatarUrl: null,
          href: href(r.person.username),
        };
      const w = r.work!,
        owner = page.owners.get(w.ownerId);
      return {
        ...base,
        kind: "series" as const,
        metric: "workViews",
        name: w.title,
        medium: w.medium,
        slug: w.slug,
        coverUrl: covers.get(coverKey(r)!) ?? null,
        href:
          (w.medium === "novel" ? "/novels/" : "/series/") +
          encodeURIComponent(w.slug),
        author: owner
          ? {
              id: owner.id,
              name: personName(owner, "authors"),
              href: href(owner.username),
            }
          : null,
      };
    };
    return new ApiResult(
      {
        topEntry: page.top ? entry(page.top) : null,
        items: page.items.map(entry),
      },
      {
        board: s.board,
        period: s.period,
        periodStart: s.window.start.toISOString(),
        periodEnd: s.window.end.toISOString(),
        timezone: "UTC",
        asOf: s.asOf.toISOString(),
        checkedAt: page.checkedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        snapshot: token,
        nextCursor: page.hasNext
          ? this.codec.encode({
              snapshotId: s.id,
              q: q.q,
              limit: q.limit,
              afterRank: page.lastExaminedRank,
            })
          : null,
        hasNext: page.hasNext,
        total: safeNumber(page.total),
        state:
          s.state === "insufficient_data"
            ? "insufficient_data"
            : page.top
              ? "ready"
              : "empty",
        ...(s.availableFrom
          ? { availableFrom: s.availableFrom.toISOString().slice(0, 10) }
          : {}),
      },
    );
  }
}
