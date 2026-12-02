import type {
  RankingPeriodId,
  RankingWindow,
} from "../../shared/contracts/rankings";
export function rankingWindow(
  period: RankingPeriodId,
  now: Date,
): RankingWindow {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(start);
  if (period === "day") end.setUTCDate(end.getUTCDate() + 1);
  else if (period === "week") {
    start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
    end.setTime(start.getTime());
    end.setUTCDate(end.getUTCDate() + 7);
  } else {
    end.setUTCDate(1);
    start.setUTCDate(1);
    start.setUTCMonth(start.getUTCMonth() - 1);
  }
  return { period, start, end };
}
