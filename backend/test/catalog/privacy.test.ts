import { test } from "node:test";
import assert from "node:assert/strict";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("draft is absent from foreign manuscript, public detail, public count and page", async () => {
  const f = await createCatalogFixture(),
    other = await createCatalogFixture();
  try {
    const created = await f.create(),
      id = created.body.data.id;
    assert.equal(
      (
        await other.h.request({
          method: "GET",
          path: "/api/v1/works/" + id + "/manuscript",
          token: other.session.accessToken,
        })
      ).status,
      404,
    );
    for (const token of [undefined, f.session.accessToken])
      assert.equal(
        (
          await f.h.request({
            method: "GET",
            path: "/api/v1/works/" + id,
            token,
          })
        ).status,
        404,
      );
    const list = await f.h.request({
      method: "GET",
      path: "/api/v1/works?q=The%20Last%20Lantern&limit=1",
    });
    assert.equal(list.status, 200);
    assert.ok(!list.body.data.some((w: any) => w.id === id));
    const reference = await f.h.db.work.create({
      data: {
        ownerId: f.session.user.id,
        coverId: f.cover.id,
        title: "Unique public privacy probe " + id,
        titleKey: id,
        synopsis: f.input.synopsis,
        slug: "probe-" + id,
        status: "releasing",
        visibility: "public",
        publishedChapterCount: 1,
        chapterCount: 1,
        declaredContentRating: "safe",
        effectiveContentRating: "safe",
      },
    });
    const publicList = await f.h.request({
      method: "GET",
      path:
        "/api/v1/works?q=" + encodeURIComponent(reference.title) + "&limit=1",
    });
    // A cached count without an actual published revision never grants access.
    assert.equal(publicList.body.meta.total, 0);
    await f.h.db.work.update({
      where: { id: reference.id },
      data: { visibility: "hidden" },
    });
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path:
            "/api/v1/works?q=" +
            encodeURIComponent(reference.title) +
            "&limit=1",
        })
      ).body.meta.total,
      0,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("linked cover access follows current visibility instead of old signed URL state", async () => {
  const f = await createCatalogFixture();
  try {
    const r = await f.create(),
      id = r.body.data.id;
    await f.h.db.work.update({
      where: { id },
      data: {
        status: "releasing",
        visibility: "public",
        chapterCount: 1,
        publishedChapterCount: 1,
      },
    });
    const path = "/api/v1/media/" + f.cover.id + "/access";
    assert.equal((await f.h.request({ method: "GET", path })).status, 200);
    await f.h.db.work.update({ where: { id }, data: { visibility: "hidden" } });
    assert.equal((await f.h.request({ method: "GET", path })).status, 404);
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .status,
      200,
    );
  } finally {
    await f.h.close();
  }
});
