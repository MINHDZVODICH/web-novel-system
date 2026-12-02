import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";

const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: "urn:novelverse:media", components: spec.components });
const v = (n: string) =>
  ajv.compile({ $ref: `urn:novelverse:media#/components/schemas/${n}` });

test("Media upload contract rejects retired purposes and validates allowed", () => {
  const validate = v("UploadInput");

  // Should permit cover
  assert.equal(
    validate({
      purpose: "cover",
      fileName: "test.jpg",
      contentType: "image/jpeg",
      sizeBytes: 1000,
    }),
    true
  );

  // Should reject retired chapter_page
  assert.equal(
    validate({
      purpose: "chapter_page",
      fileName: "1.webp",
      contentType: "image/webp",
      sizeBytes: 100,
    }),
    false
  );
});
