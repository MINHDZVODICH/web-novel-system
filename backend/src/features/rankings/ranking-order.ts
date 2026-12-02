import type {
  RankingCandidate,
  RankedCandidate,
} from "../../shared/contracts/rankings";
import { ApiFailure } from "../../shared/filters/api-exception.filter";
export function rankCandidates(rows: RankingCandidate[]): RankedCandidate[] {
  const ids = new Set<string>();
  for (const r of rows) {
    if (r.score < 0n || r.score > 9223372036854775807n || ids.has(r.entityId))
      throw new ApiFailure(
        503,
        "RANKING_503",
        "Ranking metrics are currently unavailable.",
      );
    ids.add(r.entityId);
  }
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  return rows
    .filter((r) => r.score > 0n)
    .sort((a, b) =>
      a.score > b.score
        ? -1
        : a.score < b.score
          ? 1
          : cmp(a.tieName.toLowerCase(), b.tieName.toLowerCase()) ||
            cmp(a.entityId.toLowerCase(), b.entityId.toLowerCase()),
    )
    .map((r, i) => ({
      entityId: r.entityId,
      score: r.score,
      rank: BigInt(i + 1),
    }));
}
