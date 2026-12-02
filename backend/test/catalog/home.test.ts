import { test } from "node:test";
import assert from "node:assert/strict";
import { readingFixture } from "../reading/helpers";
import { DiscoveryRepository } from "../../src/features/catalog/discovery.repository";
test("home_metric_boundaries share discovery sorts and never invent a demo dataset", async () => {
  const f = await readingFixture("comic");
  try {
    const ticket = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    await f.event(ticket);
    f.clock.advance(60000);
    const home = await f.h.request({
      method: "GET",
      path: "/api/v1/home?medium=comic",
    });
    assert.equal(home.status, 200, JSON.stringify(home.body));
    assert.equal(home.body.data.medium, "comic");
    assert.deepEqual(
      home.body.data.shelves.map((x: any) => x.key),
      [
        "trending",
        "popular",
        "top-rated",
        "recently-updated",
        "recently-added",
      ],
    );
    for (const shelf of home.body.data.shelves) {
      assert.ok(shelf.items.length <= 12);
      assert.ok(
        shelf.items.every(
          (x: any) => x.medium === "comic" && x.contentRating === "safe",
        ),
      );
      const sorted = await f.h.request({
        method: "GET",
        path: `/api/v1/works?medium=comic&sort=${shelf.sort}&limit=12`,
      });
      assert.deepEqual(
        shelf.items.map((x: any) => x.id),
        sorted.body.data.map((x: any) => x.id),
      );
    }
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1/home?language=en" }))
        .status,
      400,
    );
    const repo = f.h.resolve<DiscoveryRepository>(DiscoveryRepository),
      old = repo.search.bind(repo);
    repo.search = async () => ({ ids: [], total: 0n, seed: undefined });
    const empty = await f.h.request({ method: "GET", path: "/api/v1/home" });
    assert.ok(empty.body.data.shelves.every((s: any) => s.items.length === 0));
    repo.search = old;
  } finally {
    await f.h.close();
  }
});
test("trending excludes current minute and seven-day boundary is inclusive only at lower edge", async () => {
  const a = await readingFixture(),
    b = await readingFixture();
  try {
    const prefix = `window-${a.workId}`;
    for (const f of [a, b])
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { title: prefix + (f === a ? "A" : "B"), titleKey: prefix },
      });
    b.clock.advance(1000 - (b.clock.now().getTime() % 60000));
    const t = (await b.start()).body.data.ticket;
    b.clock.advance(3000);
    await b.event(t);
    const get = () =>
      b.h.request({
        method: "GET",
        path: `/api/v1/works?q=${prefix}&sort=trending`,
      });
    assert.equal((await get()).body.data[0].id, a.workId);
    b.clock.advance(60000);
    assert.equal((await get()).body.data[0].id, b.workId);
    b.clock.advance(7 * 86400000 - 60000);
    assert.equal((await get()).body.data[0].id, b.workId);
    b.clock.advance(60000);
    assert.equal((await get()).body.data[0].id, a.workId);
  } finally {
    await a.h.close();
    await b.h.close();
  }
});
