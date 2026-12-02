import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMediaFixture,
  coverInput,
  upload,
} from "../helpers/media-fixture";
test("grant binds owner key purpose size MIME and five-minute expiry", async () => {
  const f = await createMediaFixture();
  try {
    const r = await upload(f);
    assert.equal(r.status, 201);
    assert.equal(r.body.data.upload.method, "POST");
    const a = await f.h.db.mediaAsset.findUniqueOrThrow({
      where: { id: r.body.data.assetId },
    });
    assert.equal(a.ownerId, f.session.user.id);
    assert.match(
      a.sourceKey,
      new RegExp("^staging/" + f.session.user.id + "/" + a.id + "/"),
    );
    assert.ok(!a.sourceKey.includes(".."));
    assert.equal(
      new Date(r.body.data.expiresAt).getTime(),
      f.clock.now().getTime() + 300000,
    );
    assert.equal(f.storage.grants[0].sizeBytes, 5242880);
    assert.equal(r.headers["cache-control"], "no-store");
    for (const invalid of [
      { ...coverInput, sizeBytes: 5242881 },
      { ...coverInput, contentType: "image/webp" },
      { ...coverInput, purpose: "avatar" },
    ])
      assert.equal((await upload(f, invalid)).status, 400);
  } finally {
    await f.h.close();
  }
});
test("write-banned author cannot request a grant and pending completion stays pending", async () => {
  const f = await createMediaFixture();
  try {
    const r = await upload(f);
    const pending = await f.h.request({
      method: "POST",
      path: "/api/v1/media/uploads/" + r.body.data.assetId + "/completion",
      token: f.session.accessToken,
      body: {},
    });
    assert.equal(pending.status, 409);
    assert.equal(pending.body.error.code, "MEDIA_409");
    assert.equal(pending.body.error.details.retryAfter, 2);
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    assert.equal((await upload(f)).status, 403);
    assert.equal(f.storage.grants.length, 1);
  } finally {
    await f.h.close();
  }
});
