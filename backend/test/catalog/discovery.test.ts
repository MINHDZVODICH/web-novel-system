import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "../reading/helpers";
test("discovery_query_validation literal search and strict public filters", async () => {
  const f = await readingFixture();
  try {
    const title = `Q%_\\${randomUUID().slice(0, 6)}`;
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { title, titleKey: title.toLowerCase(), releaseYear: 2026 },
    });
    const get = (q: string) =>
      f.h.request({ method: "GET", path: "/api/v1/works?" + q });
    const r = await get("q=" + encodeURIComponent(title));
    assert.equal(r.status, 200);
    assert.deepEqual(
      r.body.data.map((x: any) => x.id),
      [f.workId],
    );
    assert.equal(r.body.meta.limit, 36);
    for (const q of [
      "sort=DROP%20TABLE",
      "unknown=1",
      "status=draft",
      "limit=101",
      "genreId=bad",
      "medium=novel&type=manga",
      "q=" + "x".repeat(101),
    ])
      assert.equal((await get(q)).status, 400, q);
    assert.equal(
      (
        await get(
          `q=${encodeURIComponent(title)}&genreId=${f.genre.id}&year=2026&minChapters=1`,
        )
      ).body.data.length,
      1,
    );
    assert.equal(
      (await get(`q=${encodeURIComponent(title)}&year=2025`)).body.data.length,
      0,
    );
    assert.equal(
      (await get(`q=${encodeURIComponent(title)}&minChapters=2`)).body.data
        .length,
      0,
    );
    const s = await f.h.request({
      method: "GET",
      path: "/api/v1/works/suggestions?q=" + encodeURIComponent(title),
    });
    assert.equal(s.status, 200);
    assert.equal(s.body.data[0].id, f.workId);
    assert.deepEqual(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/works/suggestions?q=%20",
        })
      ).body.data,
      [],
    );
  } finally {
    await f.h.close();
  }
});
test("discovery_metric_order and public timestamps use eligible activity and refreshed ratings", async () => {
  const a = await readingFixture(),
    b = await readingFixture();
  try {
    const prefix = `metric-${randomUUID()}`;
    for (const [f, suffix] of [
      [a, "A"],
      [b, "B"],
    ] as const)
      await f.h.db.work.update({
        where: { id: f.workId },
        data: {
          title: prefix + suffix,
          titleKey: (prefix + suffix).toLowerCase(),
        },
      });
    const ticket = (await b.start()).body.data.ticket;
    b.clock.advance(3000);
    await b.event(ticket);
    const query = (sort: string, extra = "") =>
      a.h.request({
        method: "GET",
        path: `/api/v1/works?q=${prefix}&sort=${sort}${extra}`,
      });
    const popular = await query("popularity");
    assert.equal(popular.body.data[0].id, b.workId);
    assert.equal(popular.body.data[0].viewCount, 1);
    assert.equal(popular.body.data[1].rating, null);
    const id = randomUUID();
    const one = await query("random", `&seed=${id}&limit=1`),
      two = await query("random", `&seed=${id}&limit=1&page=2`);
    assert.notEqual(one.body.data[0].id, two.body.data[0].id);
    assert.equal(
      (await query("random", `&seed=${id}&limit=1`)).body.data[0].id,
      one.body.data[0].id,
    );
    const auto = await query("random");
    assert.ok(auto.body.meta.seed);
    const original = popular.body.data.find(
      (x: any) => x.id === a.workId,
    ).updatedAt;
    await a.h.db.work.update({
      where: { id: a.workId },
      data: { updatedAt: new Date(Date.now() + 10000000) },
    });
    assert.equal(
      (await query("updated")).body.data.find((x: any) => x.id === a.workId)
        .updatedAt,
      original,
    );
    const vote = await a.h.request({
      method: "PUT",
      path: `/api/v1/me/ratings/${a.workId}`,
      token: a.session.accessToken,
      body: { expectedVersion: 0, rating: 8.7 },
    });
    assert.equal(vote.status, 200);
    const { RatingRefreshWorker } =
      await import("../../src/features/library/rating-refresh.worker");
    const worker =
      a.h.resolve<InstanceType<typeof RatingRefreshWorker>>(
        RatingRefreshWorker,
      );
    const [m] = await a.h.db.$queryRaw<
      any[]
    >`SELECT rating_dirty_generation AS generation FROM public_work_metrics WHERE work_id=${a.workId}::uuid`;
    await worker.refresh({ workId: a.workId, generation: m.generation });
    const rated = await query("top_rated");
    assert.equal(rated.body.data[0].id, a.workId);
    assert.equal(rated.body.data[0].rating, 8.7);
    assert.equal(rated.body.data[0].bookmarkCount, 1);
  } finally {
    await a.h.close();
    await b.h.close();
  }
});
test("discovery arrays all-match, public tag output, deterministic ties and overflow fail closed", async () => {
  const a = await readingFixture(),
    b = await readingFixture("comic");
  try {
    const prefix = `filters-${randomUUID()}`;
    for (const f of [a, b])
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { title: prefix, titleKey: prefix },
      });
    const tag = await a.h.db.taxonomy.create({
      data: { kind: "tag", slug: "tag-" + randomUUID(), name: "Public tag" },
    });
    await a.h.db.workTaxonomy.create({
      data: { workId: a.workId, taxonomyId: tag.id },
    });
    const get = (suffix: string) =>
      a.h.request({
        method: "GET",
        path: `/api/v1/works?q=${prefix}${suffix}`,
      });
    let r = await get(`&genreId=${a.genre.id}&tagId=${tag.id}`);
    assert.deepEqual(
      r.body.data.map((x: any) => x.id),
      [a.workId],
    );
    assert.equal(r.body.data[0].tags[0].name, "Public tag");
    r = await get(
      "&medium=comic&type=manga&type=manhwa&status=releasing&status=hiatus",
    );
    assert.deepEqual(
      r.body.data.map((x: any) => x.id),
      [b.workId],
    );
    assert.equal(
      (await get(`&genreId=${a.genre.id}&genreId=${randomUUID()}`)).body.data
        .length,
      0,
    );
    r = await get("&sort=top_rated");
    assert.deepEqual(
      r.body.data.map((x: any) => x.id),
      [a.workId, b.workId].sort(),
    );
    await a.h.db
      .$executeRaw`INSERT INTO public_work_metrics(work_id,view_count) VALUES(${a.workId}::uuid,9007199254740992) ON CONFLICT(work_id) DO UPDATE SET view_count=EXCLUDED.view_count`;
    assert.equal((await get("&sort=popularity")).status, 503);
    await a.h.db
      .$executeRaw`UPDATE public_work_metrics SET view_count=0 WHERE work_id=${a.workId}::uuid`;
  } finally {
    await a.h.close();
    await b.h.close();
  }
});
