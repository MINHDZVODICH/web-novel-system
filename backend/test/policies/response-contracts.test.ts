import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { createSessionFixture } from "../helpers/session-fixture";
import { backupPolicies, putPolicy } from "./fixtures";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false });
addFormats(ajv);
ajv.addSchema({
  $id: "urn:novelverse:uc133-response",
  components: spec.components,
});
test("actual public policy success, missing and unknown responses match OpenAPI envelopes", async () => {
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    await putPolicy(h.db);
    await h.db.policyRevision.deleteMany({ where: { slug: "privacy" } });
    await h.db.policyDocument.deleteMany({ where: { slug: "privacy" } });
    for (const [slug, status] of [
      ["rules", 200],
      ["privacy", 503],
      ["unknown", 404],
    ] as const) {
      const r = await h.request({
        method: "GET",
        path: "/api/v1/policies/" + slug,
      });
      assert.equal(r.status, status);
      const response =
        spec.paths["/policies/{slug}"].get.responses[String(status)];
      const schema = response.$ref
        ? spec.components.responses[response.$ref.split("/").at(-1)].content[
            "application/json"
          ].schema
        : response.content["application/json"].schema;
      const validate = ajv.compile({ ...schema, components: spec.components });
      assert.equal(validate(r.body), true, JSON.stringify(validate.errors));
    }
  } finally {
    await restore();
    await h.close();
  }
});
