import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false });
addFormats(ajv);
ajv.addSchema({ $id: "urn:uc335:schemas", components: spec.components });
const v = (name: string) =>
  ajv.compile({ $ref: "urn:uc335:schemas#/components/schemas/" + name });
test("visibility/delete contract matches strict runtime routes and idempotency", () => {
  assert.deepEqual(
    spec.components.schemas.VisibilityInput.properties.visibility.enum,
    ["public", "hidden"],
  );
  assert.ok(spec.paths["/works/deletions"]?.post?.security);
  assert.ok(spec.paths["/admin/works/{workId}"]?.delete?.security);
  assert.ok(spec.paths["/me/works/{workId}/published-chapters"]?.get?.security);
  assert.ok(
    spec.paths["/works/{workId}"].delete.parameters.some(
      (p: any) =>
        p.in === "header" &&
        p.name.toLowerCase() === "idempotency-key" &&
        p.required,
    ),
  );
  const batch = v("WorkDeletionBatchInput");
  assert.equal(batch({ items: [] }), false);
});
test("metadata patch rejects null cover empty genres and protected fields", () => {
  const patch = v("WorkPatch");
  assert.equal(patch({ expectedVersion: 1 }), false);
  assert.equal(patch({ expectedVersion: 1, coverId: null }), false);
  assert.equal(patch({ expectedVersion: 1, genreIds: [] }), false);
  assert.equal(patch({ expectedVersion: 1, title: "Valid title" }), true);
  for (const key of [
    "medium",
    "type",
    "ownerId",
    "tagIds",
    "status",
    "visibility",
    "slug",
  ])
    assert.equal(
      patch({ expectedVersion: 1, title: "Title", [key]: "bad" }),
      false,
    );
  assert.equal(patch({ expectedVersion: 1, warningIds: [] }), true);
});
