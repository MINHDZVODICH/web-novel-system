import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("owned list filters then orders selected, newest zero-published, and alphabetical others", async () => {
  const f = await createCatalogFixture();
  try {
    const ids: Record<string, string> = {};
    for (const title of ["Zebra", "Beta", "Older empty", "Newer empty"]) {
      f.clock.advance(1);
      const r = await f.create({ ...f.input, title });
      ids[title] = r.body.data.id;
      if (["Zebra", "Beta"].includes(title))
        await f.h.db.work.update({
          where: { id: r.body.data.id },
          data: {
            status: "releasing",
            visibility: "public",
            chapterCount: 1,
            publishedChapterCount: 1,
          },
        });
    }
    const path = "/api/v1/me/works";
    const ordered = await f.h.request({
      method: "GET",
      path: path + "?selectedIds=" + ids.Zebra + "&selectedIds=" + randomUUID(),
      token: f.session.accessToken,
    });
    assert.equal(ordered.status, 200);
    assert.deepEqual(
      ordered.body.data.map((w: any) => w.title),
      ["Zebra", "Newer empty", "Older empty", "Beta"],
    );
    const page = await f.h.request({
      method: "GET",
      path: path + "?page=2&limit=2",
      token: f.session.accessToken,
    });
    assert.equal(page.body.meta.total, 4);
    assert.deepEqual(
      page.body.data.map((w: any) => w.title),
      ["Beta", "Zebra"],
    );
    const filtered = await f.h.request({
      method: "GET",
      path: path + "?status=draft&q=empty",
      token: f.session.accessToken,
    });
    assert.deepEqual(
      filtered.body.data.map((w: any) => w.title),
      ["Newer empty", "Older empty"],
    );
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: path + "?limit=101",
          token: f.session.accessToken,
        })
      ).status,
      400,
    );
  } finally {
    await f.h.close();
  }
});
test("banned owner keeps owned reads and current read-only capabilities", async () => {
  const f = await createCatalogFixture();
  try {
    const created = await f.create();
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    const r = await f.h.request({
      method: "GET",
      path: "/api/v1/works/" + created.body.data.id + "/manuscript",
      token: f.session.accessToken,
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.canEditWork, false);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me/works",
          token: f.session.accessToken,
        })
      ).status,
      200,
    );
    assert.equal((await f.create()).status, 403);
  } finally {
    await f.h.close();
  }
});

test("literal wildcard search keeps count and returned items consistent", async () => {
  const f = await createCatalogFixture();
  try {
    await f.create();
    const r = await f.h.request({
      method: "GET",
      path: "/api/v1/me/works?q=%25",
      token: f.session.accessToken,
    });
    assert.equal(r.body.meta.total, 0);
    assert.deepEqual(r.body.data, []);
  } finally {
    await f.h.close();
  }
});

test("a database failure is unavailable, never an empty owned list", async () => {
  const f = await createCatalogFixture();
  const { createHttpHarness } = await import("../helpers/http-harness");
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.port = "1";
  const down = await createHttpHarness({ databaseUrl: url.toString() });
  try {
    const r = await down.request({
      method: "GET",
      path: "/api/v1/me/works",
      token: f.session.accessToken,
    });
    assert.equal(r.status, 503);
    assert.equal(r.body.success, false);
    assert.equal(r.body.data, undefined);
  } finally {
    await down.close();
    await f.h.close();
  }
});
