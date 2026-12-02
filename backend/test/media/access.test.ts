import { test } from "node:test";
import assert from "node:assert/strict";
import { createMediaFixture, readyAsset } from "../helpers/media-fixture";
test("ready unattached covers are visible only to the owner with short no-store signed access", async () => {
  const f = await createMediaFixture(),
    other = await createMediaFixture();
  try {
    const a = await readyAsset(f);
    const path = "/api/v1/media/" + a.id + "/access";
    for (const token of [undefined, other.session.accessToken])
      assert.equal(
        (await f.h.request({ method: "GET", path, token })).status,
        404,
      );
    const r = await f.h.request({
      method: "GET",
      path,
      token: f.session.accessToken,
    });
    assert.equal(r.status, 200);
    assert.equal(r.headers["cache-control"], "no-store");
    assert.equal(
      new Date(r.body.data.expiresAt).getTime(),
      f.clock.now().getTime() + 300000,
    );
    f.storage.failSign = true;
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .status,
      503,
    );
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("foreign completion hides asset existence", async () => {
  const f = await createMediaFixture(),
    other = await createMediaFixture();
  try {
    const a = await readyAsset(f);
    const r = await other.h.request({
      method: "POST",
      path: "/api/v1/media/uploads/" + a.id + "/completion",
      token: other.session.accessToken,
      body: {},
    });
    assert.equal(r.status, 404);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
