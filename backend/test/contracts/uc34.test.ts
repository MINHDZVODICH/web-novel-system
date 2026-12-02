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
ajv.addSchema({ $id: "urn:novelverse:uc34", components: spec.components });
const v = (n: string) =>
  ajv.compile({ $ref: `urn:novelverse:uc34#/components/schemas/${n}` });
const text = {
  title: "",
  content: { kind: "text", body: "" },
  sourceMode: "text",
  policyVersion: 1,
  expectedWorkVersion: 1,
};
const page = {
  clientPageId: "5ead65fe-4108-4d43-8401-a207e980ac2d",
  assetId: null,
  fileName: "1.png",
};
test("new chapter may omit number and save text", () => {
  const c = v("ChapterCreate");
  assert.equal(c(text), true, JSON.stringify(c.errors));
  assert.equal(c({ ...text, number: 201 }), true);
  for (const number of [0, -1, 1.5, 9007199254740992])
    assert.equal(c({ ...text, number }), false);
});
test("strict save rejects renumbering and client ownership or permissions", () => {
  const c = v("ChapterCreate"),
    patch = v("ChapterPatch");
  for (const key of ["ownerId", "medium", "canPublish", "status", "visibility"])
    assert.equal(c({ ...text, [key]: "x" }), false);
  const { expectedWorkVersion, ...draft } = text;
  assert.equal(
    patch({ ...draft, expectedVersion: 1 }),
    true,
    JSON.stringify(patch.errors),
  );
  assert.equal(patch({ ...draft, expectedVersion: 1, number: 2 }), false);
});
test("content union cannot smuggle invalid content or comic sourceMode", () => {
  const c = v("ChapterCreate");
  assert.equal(c({ ...text, title: "a".repeat(101) }), false);
  assert.equal(
    c({ ...text, content: { kind: "text", body: "x".repeat(50001) } }),
    false,
  );
  assert.equal(c({ ...text, sourceMode: "images" }), false);
});
test("publication carries selected draft and explicit consent; schedule requires UTC instant", () => {
  const { expectedWorkVersion, ...draft } = text;
  const p = v("PublicationInput"),
    s = v("ScheduleInput");
  assert.equal(
    p({ expectedVersion: 1, acceptedGuidelines: true, draft }),
    true,
    JSON.stringify(p.errors),
  );
  assert.equal(p({ expectedVersion: 1, acceptedGuidelines: false }), false);
  assert.equal(
    s({
      expectedVersion: 1,
      acceptedGuidelines: true,
      publishAt: "2030-01-01T00:00:00Z",
    }),
    true,
  );
  assert.equal(s({ expectedVersion: 1, acceptedGuidelines: true }), false);
});

test("all API references resolve, including chapter error envelopes", () => {
  const visit = (x: any) => {
    if (!x || typeof x !== "object") return;
    if (typeof x.$ref === "string" && x.$ref.startsWith("#/")) {
      let node: any = spec;
      for (const part of x.$ref.slice(2).split("/"))
        node = node?.[part.replace(/~1/g, "/").replace(/~0/g, "~")];
      assert.ok(node, x.$ref);
    }
    Object.values(x).forEach(visit);
  };
  visit(spec);
});


test("chapter output and idempotency headers retain concrete UUID/version/date types", () => {
 const validate = v("ChapterDraft"), uuid = "5ead65fe-4108-4d43-8401-a207e980ac2d";
 const draft = { id:uuid,workId:uuid,number:1,title:"Chapter",version:1,state:"draft",updatedAt:"2030-01-01T00:00:00Z",publishedAt:null,scheduledAt:null,workVersion:1,draftRevisionId:uuid,publishedRevisionId:null,scheduledRevisionId:null,draft:{title:"Chapter",content:{kind:"text",body:""},sourceMode:"text",policyVersion:1},warnings:[],pageAssets:[],publicationIssue:null };
 assert.equal(validate(draft),true,JSON.stringify(validate.errors));
 for (const field of ["workId","draftRevisionId","workVersion","publishedAt"]) assert.equal(validate({...draft,[field]:"invalid"}),false,field);
 const header=spec.paths["/works/{workId}/chapters"].post.parameters.find((p:any)=>p.name==="Idempotency-Key");
 assert.equal(ajv.compile(header.schema)("invalid"),false);
});
