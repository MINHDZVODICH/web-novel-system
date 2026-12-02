import { test } from "node:test";
import assert from "node:assert/strict";
import { RankingCursorCodec } from "../src/features/rankings/ranking-cursor";
import { loadConfig } from "../src/config/env";
const cfg = {
  databaseUrl: "postgresql://test@localhost/novelverse_test",
  webOrigin: "http://127.0.0.1:3001",
  port: 0,
  nodeEnv: "test",
  jwtSigningKey: "j".repeat(32),
  jwtKeyId: "test",
  jwtPreviousKeys: {},
  rankingsCursorSecret: "c".repeat(32),
};
test("cursor_integrity_and_binding", () => {
  const codec = new RankingCursorCodec(cfg),
    input = {
      snapshotId: "11111111-1111-4111-8111-111111111111",
      q: " a_% ",
      limit: 40,
      afterRank: 9007199254740993n,
    };
  const token = codec.encode(input);
  assert.equal(codec.decode(token, input).afterRank, input.afterRank);
  for (const bad of [
    { ...input, q: "other" },
    { ...input, limit: 20 },
    { ...input, snapshotId: "22222222-2222-4222-8222-222222222222" },
  ])
    assert.throws(() => codec.decode(token, bad));
  const [payload, mac] = token.split(".");
  assert.throws(() =>
    codec.decode(
      payload + "." + (mac[0] === "A" ? "B" : "A") + mac.slice(1),
      input,
    ),
  );
  assert.throws(() => codec.decode("x".repeat(2049), input));
  assert.throws(() =>
    new RankingCursorCodec({ ...cfg, rankingsCursorSecret: undefined }).encode(
      input,
    ),
  );
});
test("ranking_secret_is_distinct_validated_and_optional_for_other_features", () => {
  const base = {
    DATABASE_URL: cfg.databaseUrl,
    JWT_SIGNING_KEY: cfg.jwtSigningKey,
  };
  assert.equal(loadConfig(base).rankingsCursorSecret, undefined);
  for (const key of ["short", cfg.jwtSigningKey, "CHANGE_ME".repeat(8)])
    assert.throws(() => loadConfig({ ...base, RANKINGS_CURSOR_SECRET: key }));
  assert.equal(
    loadConfig({ ...base, RANKINGS_CURSOR_SECRET: cfg.rankingsCursorSecret })
      .rankingsCursorSecret,
    cfg.rankingsCursorSecret,
  );
});
