import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ $id: "urn:novelverse:uc122", components: spec.components });
const validator = (name: string) =>
  ajv.compile({ $ref: `urn:novelverse:uc122#/components/schemas/${name}` });
const operation = spec.paths["/me/settings"];
const example =
  operation.get.responses["200"].content["application/json"].example;
const localReader = {
  font: "Default",
  fontSize: 18,
  lineHeight: 1.75,
  spacing: 1.5,
  textWidth: 70,
  stripWidth: 50,
  stripGap: 0,
  background: "#fffdf8",
  textColor: "#252a31",
  natural: false,
  progress: true,
  chapterIndicator: false,
  progressBar: false,
  progressPosition: "bottom-center",
  continuous: false,
  autoScroll: "Off",
};
test("server settings patch rejects reader while retaining versioned other groups", () => {
  const v = validator("SettingsPatch");
  assert.equal(v({ expectedVersion: 1, reader: localReader }), false);
  for (const group of ["appearance", "privacy", "notifications", "discovery"]) {
    assert.equal(
      v({ expectedVersion: 1, [group]: example.data[group] }),
      true,
      JSON.stringify(v.errors),
    );
    assert.equal(v({ [group]: example.data[group] }), false);
  }
});
test("server settings responses need no reader and reject an injected local reader", () => {
  const v = validator("UserSettings");
  const { reader: ignored, ...server } = example.data;
  assert.equal(v(server), true, JSON.stringify(v.errors));
  assert.equal(v({ ...server, reader: localReader }), false);
});
test("GET and PATCH examples validate and do not promise a server reader group", () => {
  for (const method of ["get", "patch"]) {
    const content =
      operation[method].responses["200"].content["application/json"];
    const v = ajv.compile({ ...content.schema, components: spec.components });
    assert.equal(v(content.example), true, JSON.stringify(v.errors));
    assert.equal(Object.hasOwn(content.example.data, "reader"), false);
  }
});
