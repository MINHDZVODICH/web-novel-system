import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
test("UC6.7 schemas describe Member snapshots with exact decimal scores", () => {
  const s = parse(
    readFileSync(
      new URL("../../../docs/openapi.yaml", import.meta.url),
      "utf8",
    ),
  );
  for (const board of ["readers", "authors", "works"]) {
    const p = s.paths["/rankings/" + board].get;
    assert.equal(p["x-access"], "Member");
    assert.ok(p.parameters.some((q: any) => q.name === "snapshot"));
    assert.equal(
      p.responses["200"].content["application/json"].schema.properties.data
        .type,
      "object",
    );
  }
  assert.equal(
    s.components.schemas.RankingPersonEntry.properties.score.type,
    "string",
  );
  assert.equal(
    s.components.schemas.RankingSnapshotMeta.properties.period.enum.includes(
      "last_month",
    ),
    true,
  );
});
