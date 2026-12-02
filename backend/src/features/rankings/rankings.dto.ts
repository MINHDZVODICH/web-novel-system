import { ApiFailure } from "../../shared/filters/api-exception.filter";
import type {
  RankingBoard,
  RankingMode,
  RankingPeriodId,
} from "../../shared/contracts/rankings";
export type RankingQuery = {
  period: RankingPeriodId;
  q: string;
  limit: number;
  snapshot?: string;
  cursor?: string;
  mode?: RankingMode;
};
export function parseRankingQuery(
  board: RankingBoard,
  raw: unknown,
): RankingQuery {
  const fail = () =>
    new ApiFailure(400, "VALIDATION_400", "Invalid leaderboard query.");
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fail();
  const q = raw as Record<string, unknown>,
    allowed = [
      "period",
      "q",
      "limit",
      "snapshot",
      "cursor",
      ...(board === "works" ? ["contentMode"] : []),
    ];
  for (const key of Object.keys(q))
    if (!allowed.includes(key) || typeof q[key] !== "string") throw fail();
  const period = q.period ?? "last_month";
  if (!["day", "week", "last_month"].includes(period as string)) throw fail();
  const name = ((q.q as string | undefined) ?? "").trim();
  if (name.length > 100) throw fail();
  const limit = q.limit === undefined ? 40 : Number(q.limit);
  if (
    (q.limit !== undefined && !/^[1-9][0-9]*$/.test(q.limit as string)) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 40
  )
    throw fail();
  if (
    q.snapshot !== undefined &&
    !/^[A-Za-z0-9_-]{43}$/.test(q.snapshot as string)
  )
    throw fail();
  if (
    q.cursor !== undefined &&
    (q.snapshot === undefined ||
      (q.cursor as string).length > 2048 ||
      !(q.cursor as string).length)
  )
    throw fail();
  if (
    q.contentMode !== undefined &&
    !["safe", "all"].includes(q.contentMode as string)
  )
    throw fail();
  return {
    period: period as RankingPeriodId,
    q: name,
    limit,
    ...(q.snapshot ? { snapshot: q.snapshot as string } : {}),
    ...(q.cursor ? { cursor: q.cursor as string } : {}),
    ...(board === "works"
      ? { mode: (q.contentMode ?? "safe") as RankingMode }
      : {}),
  };
}
