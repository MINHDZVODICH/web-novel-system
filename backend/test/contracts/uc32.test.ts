import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
test("account status warning preferences are authenticated and strict", () => {
  const base = "/me/preferences/publication-status-warnings";
  assert.ok(spec.paths[base]?.get?.security);
  assert.ok(spec.paths[base + "/{status}"]?.put?.security);
  assert.deepEqual(spec.components.schemas.StatusWarningPreferences.required, [
    "completed",
    "hiatus",
  ]);
  assert.equal(
    spec.components.schemas.StatusWarningPreferenceInput.additionalProperties,
    false,
  );
});
