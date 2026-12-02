import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false });
addFormats(ajv);
ajv.addSchema({ $id: "urn:uc142:schemas", components: spec.components });
const valid = ajv.compile({
  $ref: "urn:uc142:schemas#/components/schemas/WorkStatistics",
});
const common = {
  workId: "12345678-1234-4234-8234-123456789abc",
  title: "My story",
  totalChapters: 0,
  publishedChapters: 0,
  draftChapters: 0,
  scheduledChapters: 0,
};
const novel = {
  ...common,
  medium: "novel",
  manuscriptCharacters: 0,
  manuscriptPages: null,
  manuscriptBytes: null,
};
const comic = {
  ...common,
  medium: "comic",
  manuscriptCharacters: null,
  manuscriptPages: 0,
  manuscriptBytes: "0",
};
test("UC14.2 strict novel validation and lossless byte totals", () => {
  for (const row of [
    novel,
  ])
    assert.equal(valid(row), true, JSON.stringify(valid.errors));
  for (const row of [
    comic,
    { ...comic, manuscriptBytes: "9007199254740993" },
  ])
    assert.equal(valid(row), false);
  for (const key of [
    "totalChapters",
    "publishedChapters",
    "draftChapters",
    "scheduledChapters",
  ])
    for (const n of [-1, 0.5, 9007199254740992])
      assert.equal(valid({ ...novel, [key]: n }), false);
  for (const n of [-1, 0.5, 9007199254740992]) {
    assert.equal(valid({ ...novel, manuscriptCharacters: n }), false);
  }
  for (const row of [
    { ...novel, pendingChapters: 0 },
    { ...novel, manuscriptPages: 0 },
    { ...novel, manuscriptBytes: "0" },
  ])
    assert.equal(valid(row), false);
  assert.equal(
    valid({ ...novel, totalChapters: Number.MAX_SAFE_INTEGER }),
    true,
  );
});
test("UC14.2 route documents session guard no-store and consistent examples", () => {
  const op = spec.paths["/works/{workId}/statistics"].get;
  assert.equal(op.operationId, "getWorksByWorkIdStatistics");
  assert.ok(op.security?.length);
  for (const code of ["400", "401", "403", "404", "503"])
    assert.ok(op.responses[code]);
  assert.equal(
    op.responses["200"].headers["Cache-Control"].schema.const,
    "no-store",
  );
  assert.equal(
    valid(op.responses["200"].content["application/json"].example.data),
    true,
    JSON.stringify(valid.errors),
  );
});
