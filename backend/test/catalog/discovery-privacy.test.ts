import { test } from "node:test";
import assert from "node:assert/strict";
import { readingFixture } from "../reading/helpers";
import { MEDIA_URL_ACCESS } from "../../src/shared/contracts/media";
test("discovery_visibility_every_surface uses public whitelist and rechecks after cover signing", async () => {
  const f = await readingFixture();
  try {
    const w = await f.work();
    const detail = () =>
      f.h.request({ method: "GET", path: `/api/v1/works/${f.workId}` });
    const r = await detail();
    assert.equal(r.status, 200);
    assert.ok(!("canAuthor" in r.body.data.owner));
    assert.ok(!("email" in r.body.data.owner));
    for (const k of [
      "coverId",
      "visibility",
      "locked",
      "version",
      "canEditWork",
      "declaredContentRating",
    ])
      assert.ok(!(k in r.body.data), k);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/catalog/works/novel/${w.slug}`,
        })
      ).status,
      200,
    );
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { effectiveContentRating: "mature" },
    });
    assert.equal((await detail()).status, 404);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}?contentMode=all`,
        })
      ).status,
      200,
    );
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { effectiveContentRating: "safe" },
    });
    const media = f.h.resolve<any>(MEDIA_URL_ACCESS),
      old = media.access.bind(media);
    let hidden = false;
    media.access = async (...args: any[]) => {
      if (!hidden) {
        hidden = true;
        await f.h.db.work.update({
          where: { id: f.workId },
          data: { visibility: "hidden" },
        });
      }
      return old(...args);
    };
    assert.equal((await detail()).status, 404);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}`,
          token: f.session.accessToken,
        })
      ).status,
      404,
    );
    assert.ok(
      !(
        await f.h.request({
          method: "GET",
          path: "/api/v1/works?q=" + encodeURIComponent(w.title),
        })
      ).body.data.some((x: any) => x.id === f.workId),
    );
  } finally {
    await f.h.close();
  }
});
