import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mapWorkStatistics,
  type StatisticsAggregate,
} from "../src/features/catalog/work-statistics.dto";
const row: StatisticsAggregate = {
  workId: "w",
  title: "Comic",
  medium: "comic",
  totalChapters: 1n,
  publishedChapters: 0n,
  draftChapters: 1n,
  scheduledChapters: 0n,
  manuscriptCharacters: null,
  manuscriptPages: 1n,
  manuscriptBytes: 0n,
  invalidAssets: 0n,
};
test("statistics_mapping_boundaries preserves decimal bytes and rejects invalid counters/nulls", () => {
  assert.equal(
    mapWorkStatistics({ ...row, manuscriptBytes: 9007199254740993n })
      .manuscriptBytes,
    "9007199254740993",
  );
  assert.equal(
    mapWorkStatistics({
      ...row,
      totalChapters: BigInt(Number.MAX_SAFE_INTEGER),
    }).totalChapters,
    Number.MAX_SAFE_INTEGER,
  );
  for (const key of [
    "totalChapters",
    "publishedChapters",
    "draftChapters",
    "scheduledChapters",
    "manuscriptPages",
  ] as const) {
    assert.throws(() => mapWorkStatistics({ ...row, [key]: -1n }));
    assert.throws(() =>
      mapWorkStatistics({ ...row, [key]: 9007199254740992n }),
    );
  }
  assert.throws(() => mapWorkStatistics({ ...row, invalidAssets: 1n }));
  assert.throws(() => mapWorkStatistics({ ...row, manuscriptBytes: null }));
  assert.throws(() => mapWorkStatistics({ ...row, manuscriptCharacters: 0n }));
  assert.throws(() => mapWorkStatistics({ ...row, manuscriptBytes: -1n }));
  assert.throws(() =>
    mapWorkStatistics({
      ...row,
      medium: "novel",
      manuscriptCharacters: 9007199254740992n,
      manuscriptPages: null,
      manuscriptBytes: null,
    }),
  );
  assert.equal(
    mapWorkStatistics({
      ...row,
      medium: "novel",
      manuscriptCharacters: 0n,
      manuscriptPages: null,
      manuscriptBytes: null,
    }).manuscriptCharacters,
    0,
  );
});
