import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false });
addFormats(ajv);
ajv.addSchema({ $id: "urn:novelverse:uc133", components: spec.components });
const valid = ajv.compile({
  $ref: "urn:novelverse:uc133#/components/schemas/PolicyDocument",
});
test("policy contract rejects blank/unknown fields, wrong first block, invalid version/date", () => {
  const doc = {
    slug: "privacy",
    version: 1,
    updatedAt: "2026-11-13T00:00:00Z",
    blocks: [{ tag: "h1", text: "Privacy" }],
  };
  assert.equal(valid(doc), true);
  for (const change of [
    { version: 0 },
    { updatedAt: "wrong" },
    { blocks: [{ tag: "h1", text: "   " }] },
    { blocks: [{ tag: "p", text: "Wrong" }] },
    { blocks: [{ tag: "h1", text: "x", html: "bad" }] },
  ])
    assert.equal(valid({ ...doc, ...change }), false);
});
