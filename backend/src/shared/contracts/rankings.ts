import type { DbTx } from "../../core/database/database.service";
export type RankingBoard = "readers" | "authors" | "works";
export type RankingPeriodId = "day" | "week" | "last_month";
export type RankingMode = "safe" | "all";
export type RankingWindow = { period: RankingPeriodId; start: Date; end: Date };
export type RankingScore = { entityId: string; score: bigint };
export type RankingCandidate = RankingScore & { tieName: string };
export type RankedCandidate = RankingScore & { rank: bigint };
export type RankingPerson = {
  id: string;
  username: string;
  displayName: string;
  penName: string | null;
  avatarUrl: null;
};
export type RankingWork = {
  id: string;
  title: string;
  medium: "novel" | "comic";
  slug: string;
  coverId: string;
  ownerId: string;
};
export interface RankingPeopleAccess {
  current(tx: DbTx, ids: string[]): Promise<RankingPerson[]>;
}
export interface ReadingRankingStatistics {
  accountScores(
    tx: DbTx,
    board: "readers" | "authors",
    window: RankingWindow,
  ): Promise<RankingScore[]>;
}
export interface CatalogRankingAccess {
  workCandidates(
    tx: DbTx,
    window: RankingWindow,
    mode: RankingMode,
  ): Promise<RankingCandidate[]>;
  coverageFrom(tx: DbTx, now: Date): Promise<Date>;
  current(tx: DbTx, ids: string[], mode: RankingMode): Promise<RankingWork[]>;
  cover(work: RankingWork): Promise<string | null>;
}
export const RANKING_PEOPLE_ACCESS = Symbol("RankingPeopleAccess");
export const READING_RANKING_STATISTICS = Symbol("ReadingRankingStatistics");
export const CATALOG_RANKING_ACCESS = Symbol("CatalogRankingAccess");

export type SnapshotRequest = {
  board: RankingBoard;
  period: RankingPeriodId;
  mode?: RankingMode;
};
export type RankingSnapshot = SnapshotRequest & {
  id: string;
  requesterId: string;
  window: RankingWindow;
  asOf: Date;
  expiresAt: Date;
  state: "ready" | "empty" | "insufficient_data";
  availableFrom?: Date;
};

import type { components } from "./generated";
import type { ApiResult } from "../interceptors/envelope.interceptor";
export type RankingEntry =
  | components["schemas"]["RankingPersonEntry"]
  | components["schemas"]["RankingWorkEntry"];
export type RankingPage = ApiResult<{
  topEntry: RankingEntry | null;
  items: RankingEntry[];
}>;
