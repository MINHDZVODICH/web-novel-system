import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
test("Library mutations are strict versioned commands and state has explicit nullable fields", () => {
  assert.ok(spec.paths["/me/ratings/{workId}"]?.put?.security);
  const schema = spec.components.schemas.ReaderRatingInput;
  assert.ok(schema);
  const v = new Ajv({ strict: false, multipleOfPrecision: 10 }).compile(schema);
  assert.equal(v({ expectedVersion: 0, rating: 8.7 }), true);
  for (const rating of [8.75, 0, 11, "8"])
    assert.equal(v({ expectedVersion: 0, rating }), false);
  assert.equal(v({ expectedVersion: 0, rating: null }), true);
  assert.equal(v({ expectedVersion: 0, rating: 9, actorId: "spoof" }), false);
});
