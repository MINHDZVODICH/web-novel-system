import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
import { randomUUID } from "node:crypto";
import { readingFixture } from "./helpers";
import { createSessionFixture } from "../helpers/session-fixture";
import { APP_CONFIG } from "../../src/config/env";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
function check(schema: any, payload: any) {
  const ajv = new Ajv({ strict: false, allErrors: true });
  addFormats(ajv);
  const v = ajv.compile({ ...schema, components: spec.components });
  assert.ok(v(payload), JSON.stringify(v.errors));
}
test("review_actual_http_envelopes match discovery metadata and activity errors", async () => {
  const f = await readingFixture(),
    other = await createSessionFixture();
  try {
    const found = await f.h.request({
      method: "GET",
      path: "/api/v1/works?sort=random&limit=1",
    });
    assert.equal(found.status, 200);
    check(
      spec.paths["/works"].get.responses["200"].content["application/json"]
        .schema,
      found.body,
    );
    assert.ok(found.body.meta.seed);
    const ticket = (await f.start()).body.data.ticket;
    const mismatch = await f.event(ticket, {
      token: other.session.accessToken,
    });
    assert.equal(mismatch.status, 409);
    check(spec.components.schemas.ErrorEnvelope, mismatch.body);
    f.clock.advance(7200001);
    const expired = await f.event(ticket, {
      guest: true,
      cookie: (await f.start({ guest: true })).setCookie[0].split(";")[0],
    });
    assert.equal(expired.status, 409);
    check(spec.components.schemas.ErrorEnvelope, expired.body);
    const guest = await f.start({ guest: true }),
      gTicket = guest.body.data.ticket,
      cookie = guest.setCookie[0].split(";")[0];
    f.clock.advance(7200001);
    const dead = await f.event(gTicket, { guest: true, cookie });
    assert.equal(dead.status, 410);
    check(spec.components.schemas.ErrorEnvelope, dead.body);
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      ticketsPerMinute: 1,
      ipPerMinute: 100000,
    };
    const a = await f.start({ guest: true });
    const c = a.setCookie[0].split(";")[0];
    const quota = await f.start({ guest: true, cookie: c });
    assert.equal(quota.status, 429);
    check(spec.components.schemas.ErrorEnvelope, quota.body);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
