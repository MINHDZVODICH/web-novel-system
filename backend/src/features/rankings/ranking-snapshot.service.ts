import { Inject, Injectable } from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import {
  DatabaseService,
  type DbTx,
} from "../../core/database/database.service";
import {
  IDENTITY_READER,
  type IdentityReader,
  type Principal,
} from "../../shared/contracts/auth";
import { CLOCK, type Clock } from "../../shared/contracts/clock";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
import { lockReaderUsers } from "../../shared/policies/reader-user-locks";
import {
  RANKING_PEOPLE_ACCESS,
  READING_RANKING_STATISTICS,
  CATALOG_RANKING_ACCESS,
  type RankingPeopleAccess,
  type ReadingRankingStatistics,
  type CatalogRankingAccess,
  type SnapshotRequest,
  type RankingSnapshot,
  type RankingCandidate,
} from "../../shared/contracts/rankings";
import { RankingCursorCodec } from "./ranking-cursor";
import { RankingSnapshotRepository } from "./ranking-snapshot.repository";
import { rankingWindow } from "./ranking-period";
import { rankCandidates } from "./ranking-order";
const hash = (t: string) => createHash("sha256").update(t).digest("hex");
@Injectable()
export class RankingSnapshotService {
  constructor(
    @Inject(DatabaseService) private db: DatabaseService,
    @Inject(IDENTITY_READER) private identity: IdentityReader,
    @Inject(CLOCK) private clock: Clock,
    @Inject(RANKING_PEOPLE_ACCESS) private people: RankingPeopleAccess,
    @Inject(READING_RANKING_STATISTICS) private stats: ReadingRankingStatistics,
    @Inject(CATALOG_RANKING_ACCESS) private works: CatalogRankingAccess,
    @Inject(RankingSnapshotRepository) private repo: RankingSnapshotRepository,
    @Inject(RankingCursorCodec) private codec: RankingCursorCodec,
  ) {}
  async create(
    p: Principal,
    input: SnapshotRequest,
  ): Promise<{ snapshot: RankingSnapshot; token: string }> {
    await this.db.transaction(async (tx) => {
      await lockReaderUsers(tx, [p.userId]);
      await this.identity.assertSession(tx, p);
      this.codec.assertConfigured();
      const now = this.clock.now();
      if (!(await this.repo.consumeQuota(tx, p.userId, now)))
        throw new ApiFailure(
          429,
          "RANKING_429",
          "Too many leaderboard refreshes. Please try again shortly.",
          {
            retryAfterSeconds: Math.max(
              1,
              Math.ceil((60000 - (now.getTime() % 60000)) / 1000),
            ),
          },
        );
    });
    const token = randomBytes(32).toString("base64url");
    const snapshot = await this.db.client.$transaction(
      async (tx) => {
        await lockReaderUsers(tx, [p.userId]);
        await this.identity.assertSession(tx, p);
        const now = this.clock.now(),
          window = rankingWindow(input.period, now),
          mode = input.board === "works" ? (input.mode ?? "safe") : undefined;
        let candidates: RankingCandidate[] = [],
          availableFrom: Date | undefined,
          state: RankingSnapshot["state"] = "ready";
        if (input.board === "works") {
          availableFrom = await this.works.coverageFrom(tx, now);
          if (window.start < availableFrom) state = "insufficient_data";
          else candidates = await this.works.workCandidates(tx, window, mode!);
        } else {
          const scores = await this.stats.accountScores(
              tx,
              input.board,
              window,
            ),
            people = await this.people.current(
              tx,
              scores.map((r) => r.entityId),
            ),
            byId = new Map(people.map((r) => [r.id, r]));
          candidates = scores.flatMap((r) => {
            const person = byId.get(r.entityId);
            return person ? [{ ...r, tieName: person.username }] : [];
          });
        }
        const rows = rankCandidates(candidates);
        if (state !== "insufficient_data" && !rows.length) state = "empty";
        const s: RankingSnapshot = {
          id: randomUUID(),
          requesterId: p.userId,
          board: input.board,
          period: input.period,
          ...(mode ? { mode } : {}),
          window,
          asOf: now,
          expiresAt: new Date(now.getTime() + 86400000),
          state,
          ...(availableFrom ? { availableFrom } : {}),
        };
        await this.repo.insert(tx, s, hash(token), rows);
        return s;
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        maxWait: 5000,
        timeout: 10000,
      },
    );
    return { snapshot, token };
  }
  async open(
    tx: DbTx,
    p: Principal,
    token: string,
    input: SnapshotRequest,
  ): Promise<RankingSnapshot> {
    await this.identity.assertSession(tx, p);
    const row = await tx.rankingSnapshot.findFirst({
      where: { tokenHash: hash(token), requesterId: p.userId },
    });
    if (!row)
      throw new ApiFailure(
        404,
        "RANKING_SNAPSHOT_404",
        "Leaderboard snapshot not found.",
      );
    if (row.expiresAt <= this.clock.now())
      throw new ApiFailure(
        410,
        "RANKING_SNAPSHOT_EXPIRED",
        "This leaderboard has expired. Please refresh it.",
      );
    const mode = input.board === "works" ? (input.mode ?? "safe") : null;
    if (
      row.board !== input.board ||
      row.period !== input.period ||
      row.mode !== mode
    )
      throw new ApiFailure(
        409,
        "RANKING_SNAPSHOT_409",
        "This snapshot belongs to a different leaderboard or period.",
      );
    return {
      id: row.id,
      requesterId: row.requesterId,
      board: input.board,
      period: input.period,
      ...(mode ? { mode } : {}),
      window: {
        period: input.period,
        start: row.periodStart,
        end: row.periodEnd,
      },
      asOf: row.asOf,
      expiresAt: row.expiresAt,
      state: row.state as RankingSnapshot["state"],
      ...(row.availableFrom ? { availableFrom: row.availableFrom } : {}),
    };
  }
}
