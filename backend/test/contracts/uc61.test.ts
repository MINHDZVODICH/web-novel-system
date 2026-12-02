import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
test("UC6.1 OpenAPI exposes strict discovery, public profile and metric fields", () => {
  const s = parse(
    readFileSync(
      new URL("../../../docs/openapi.yaml", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(s.paths["/works/suggestions"]?.get);
  assert.ok(s.paths["/catalog/works/{medium}/{slug}"]?.get);
  assert.ok(s.components.schemas.PublicDiscoveryWork.properties.viewCount);
  assert.equal(
    s.components.schemas.PublicDiscoveryWork.additionalProperties,
    false,
  );
  assert.ok(
    s.paths["/works"].get.parameters.some((p: any) => p.name === "minChapters"),
  );
});
test("home schema caps shelves and uses the same public DTO", () => {
  const s = parse(
    readFileSync(
      new URL("../../../docs/openapi.yaml", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(s.paths["/home"]?.get);
  assert.equal(s.components.schemas.PublicHome.properties.shelves.minItems, 5);
  assert.equal(
    s.components.schemas.PublicHome.properties.shelves.items.properties.items
      .maxItems,
    12,
  );
});
