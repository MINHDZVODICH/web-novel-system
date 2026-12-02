import { test } from "node:test";
import assert from "node:assert/strict";
import { rankingWindow } from "../src/features/rankings/ranking-period";
import { rankCandidates } from "../src/features/rankings/ranking-order";
test("utc_windows_cover_calendar_boundaries", () => {
  const w = rankingWindow("week", new Date("2026-11-15T23:59:59Z"));
  assert.equal(w.start.toISOString(), "2026-11-09T00:00:00.000Z");
  assert.equal(w.end.toISOString(), "2026-11-16T00:00:00.000Z");
  const leap = rankingWindow("last_month", new Date("2024-03-01T00:00:00Z"));
  assert.equal(leap.start.toISOString(), "2024-02-01T00:00:00.000Z");
  assert.equal((leap.end.getTime() - leap.start.getTime()) / 86400000, 29);
  assert.equal(
    rankingWindow(
      "last_month",
      new Date("2026-01-01T00:00:00Z"),
    ).start.toISOString(),
    "2025-12-01T00:00:00.000Z",
  );
  const d = rankingWindow("day", new Date("2026-11-13T23:59:59Z"));
  assert.equal(d.end.toISOString(), "2026-11-14T00:00:00.000Z");
});
test("bigint_ties_have_stable_unique_ranks", () => {
  const a = "00000000-0000-4000-8000-000000000001",
    b = "00000000-0000-4000-8000-000000000002",
    c = "00000000-0000-4000-8000-000000000003";
  const r = rankCandidates([
    { entityId: c, score: 2n, tieName: "Á" },
    { entityId: b, score: 9007199254740993n, tieName: "SAME" },
    { entityId: a, score: 9007199254740993n, tieName: "same" },
    { entityId: "zero", score: 0n, tieName: "z" },
  ]);
  assert.deepEqual(
    r.map((x) => x.rank),
    [1n, 2n, 3n],
  );
  assert.deepEqual(
    r.map((x) => x.entityId),
    [a, b, c],
  );
  assert.equal(r[0].score, 9007199254740993n);
  assert.throws(() =>
    rankCandidates([{ entityId: a, score: -1n, tieName: "invalid" }]),
  );
});
