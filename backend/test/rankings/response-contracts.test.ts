import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { peopleBoardFixture, workBoardFixture } from "./board-fixtures";
import { APP_CONFIG } from "../../src/config/env";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
function check(schema: any, payload: any) {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  const validate = ajv.compile({ ...schema, components: spec.components });
  assert.ok(validate(payload), JSON.stringify(validate.errors));
}
test("actual_http_matches_openapi_success_and_all_error_branches", async () => {
  const f = await peopleBoardFixture(1);
  try {
    const first = await f.get();
    assert.equal(first.status, 200, JSON.stringify(first.body));
    check(
      spec.paths["/rankings/readers"].get.responses["200"].content[
        "application/json"
      ].schema,
      first.body,
    );
    const authors = await f.get("authors");
    assert.equal(authors.status, 200);
    check(
      spec.paths["/rankings/authors"].get.responses["200"].content[
        "application/json"
      ].schema,
      authors.body,
    );
    const results = [
      await f.get("readers", "period=bad"),
      await f.h.request({ method: "GET", path: "/api/v1/rankings/readers" }),
      await f.get("readers", "period=day&snapshot=" + "A".repeat(43)),
      await f.get("authors", "period=day&snapshot=" + first.body.meta.snapshot),
    ];
    assert.deepEqual(
      results.map((r) => r.status),
      [400, 401, 404, 409],
    );
    for (let i = 0; i < 4; i++) assert.equal((await f.get()).status, 200);
    results.push(await f.get());
    assert.equal(results.at(-1)!.status, 429);
    f.clock.advance(86400000);
    const login = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: f.input.username, password: f.input.password },
    });
    assert.equal(login.status, 200);
    const expired = await f.get(
      "readers",
      "period=day&snapshot=" + first.body.meta.snapshot,
      login.body.data.accessToken,
    );
    assert.equal(expired.status, 410);
    results.push(expired);
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.rankingsCursorSecret = undefined;
    const unavailable = await f.get(
      "readers",
      "period=day",
      login.body.data.accessToken,
    );
    assert.equal(unavailable.status, 503);
    results.push(unavailable);
    for (const r of results)
      check(spec.components.schemas.ErrorEnvelope, r.body);
  } finally {
    await f.close();
  }
});

test("actual_featured_http_matches_openapi", async () => {
  const f = await workBoardFixture();
  try {
    const response = await f.get();
    assert.equal(response.status, 200);
    check(
      spec.paths["/rankings/works"].get.responses["200"].content[
        "application/json"
      ].schema,
      response.body,
    );
  } finally {
    await f.close();
  }
});
