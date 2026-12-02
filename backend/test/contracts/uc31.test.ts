import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";

const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: "urn:novelverse:api", components: spec.components });
const validator = (name: string) =>
  ajv.compile({ $ref: `urn:novelverse:api#/components/schemas/${name}` });
const work = {
  title: "A new novel",
  synopsis: "A synopsis with at least thirty characters.",
  medium: "novel",
  coverId: "7b9ba684-7108-41da-bd35-3ca34d676984",
  genreIds: ["75d14156-d6ba-44ca-bd54-a56c59888704"],
  warningIds: [],
  declaredContentRating: "safe",
};

test("complete UC3.1 metadata creates a request without removed fields", () => {
  const validate = validator("WorkCreate");
  assert.equal(validate(work), true, JSON.stringify(validate.errors));
});
for (const field of [
  "plannedChapters",
  "mode",
  "owner",
  "visibility",
  "status",
])
  test(`create rejects client-controlled ${field}`, () => {
    const validate = validator("WorkCreate");
    assert.equal(validate(work), true, JSON.stringify(validate.errors));
    assert.equal(
      validate({
        ...work,
        [field]: field === "plannedChapters" ? 10 : "example",
      }),
      false,
    );
  });
test("create accepts supported work languages and rejects unknown languages", () => {
  const validate = validator("WorkCreate");
  for (const language of [
    "Vietnamese",
    "English",
    "Chinese (Simplified)",
    "Japanese",
    "Korean",
  ]) {
    assert.equal(validate({ ...work, language }), true, language);
  }
  assert.equal(validate({ ...work, language: "Other" }), false);
});
test("create requires genres but permits no warnings and more than three genres", () => {
  const validate = validator("WorkCreate");
  assert.equal(validate({ ...work, genreIds: [] }), false);
  const ids = [1, 2, 3, 4].map(
    (n) => `75d14156-d6ba-44ca-bd54-a56c5988870${n}`,
  );
  assert.equal(
    validate({ ...work, genreIds: ids }),
    true,
    JSON.stringify(validate.errors),
  );
});
test("create wire bounds title and synopsis without guessing JavaScript normalization", () => {
  const v = validator("WorkCreate");
  for (const [field, min, max] of [
    ["title", 3, 100],
    ["synopsis", 30, 500],
  ] as const) {
    assert.equal(v({ ...work, [field]: "x".repeat(min - 1) }), false);
    assert.equal(v({ ...work, [field]: "x".repeat(min) }), true);
    assert.equal(v({ ...work, [field]: "x".repeat(max) }), true);
    assert.equal(v({ ...work, [field]: "x".repeat(max + 1) }), false);
  }
});
test("author acceptance requires explicit agreement and a positive version", () => {
  const operation = spec.paths["/me/author-access"].post;
  assert.ok(
    operation.requestBody,
    "author access cannot remain an empty-body privilege toggle",
  );
  const v = ajv.compile({
    $ref: "urn:novelverse:api#/components/schemas/AuthorAccessInput",
  });
  assert.equal(v({ accepted: true, termsVersion: 1 }), true);
  assert.equal(v({ accepted: false, termsVersion: 1 }), false);
  assert.equal(v({ accepted: true, termsVersion: 0 }), false);
  assert.equal(v({}), false);
});
test("sessions and capabilities bind previews and author write restrictions to server state", () => {
  const schemas = spec.components.schemas;
  for (const name of ["canCreateWork", "canEditWork", "authorRestriction"])
    assert.ok(schemas.AuthUser.required.includes(name), name);
  assert.ok(schemas.AuthSession.required.includes("sessionId"));
  const v = validator("AuthorRestriction");
  assert.equal(v({ kind: "permanent", endsAt: null }), true);
  assert.equal(v({ kind: "temporary", endsAt: null }), false);
  assert.equal(v({ kind: "none", endsAt: null }), true);
});
test("content classification is two-level and does not preserve legacy sexual-only categories", () => {
  const v = validator("ContentRating");
  for (const rating of ["safe", "mature"]) assert.equal(v(rating), true);
  for (const rating of ["suggestive", "erotica", "pornographic"])
    assert.equal(v(rating), false);
});
test("author terms are readable as a versioned document", () => {
  const slug = spec.paths["/policies/{slug}"].get.parameters.find(
    (p: any) => p.name === "slug",
  );
  assert.ok(slug.schema.enum.includes("author-terms"));
});
test("owned work carries a stable cover identifier for retry separate from signed URL", () => {
  assert.ok(spec.components.schemas.OwnedWork.required.includes("coverId"));
});
test("catalog operations and non-origin comic format filters remain addressable", () => {
  assert.equal(spec.paths["/works"].post.operationId, "postWorks");
  assert.equal(
    spec.paths["/works/{workId}/manuscript"].get.operationId,
    "getWorksByWorkIdManuscript",
  );
  const params = spec.paths["/works"].get.parameters;
  const type = params.find((p: any) => p.name === "type");
  assert.ok(type, "comic format is not author origin classification");
  assert.equal(
    params.some((p: any) => p.name === "language"),
    true,
  );
});

test("story create rejects comic types", () => {
  const validate = validator("WorkCreate");
  for (const type of ["manga", "manhwa", "manhua", "comic"])
    assert.equal(
      validate({ ...work, medium: "comic", type }),
      false,
    );
});
