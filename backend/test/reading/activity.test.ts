import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "./helpers";
import { createCatalogFixture } from "../helpers/catalog-fixture";
import { CatalogPublicMetricsWriter } from "../../src/features/catalog/public-metrics-writer";
test("activity admission uses server age and deduplicates retries tabs and atomic completion", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await readingFixture(medium);
    try {
      const t = (await f.start()).body.data.ticket,
        eid = randomUUID();
      f.clock.advance(2999);
      let r = await f.event(t, { eventId: eid });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.data.outcome, "too_early");
      assert.equal((await f.metrics()).view_count, 0n);
      f.clock.advance(1);
      r = await f.event(t, { eventId: eid });
      assert.equal(r.body.data.outcome, "counted");
      assert.equal((await f.metrics()).view_count, 1n);
      assert.equal(
        (await f.event(t, { eventId: eid })).body.data.outcome,
        "duplicate",
      );
      assert.equal(
        (await f.event(t, { eventId: eid, kind: "complete", endVisible: true }))
          .status,
        409,
      );
      const second = (await f.start()).body.data.ticket;
      f.clock.advance(3000);
      await Promise.all([f.event(second), f.event(second), f.event(t)]);
      assert.equal((await f.metrics()).view_count, 1n);
      assert.equal(
        (await f.event(t, { kind: "complete", endVisible: false })).status,
        400,
      );
      assert.equal(
        (await f.event(t, { kind: "complete", endVisible: true })).body.data
          .outcome,
        "counted",
      );
      await f.event(second, { kind: "complete", endVisible: true });
      const rows = await f.h.db.$queryRaw<
        any[]
      >`SELECT * FROM actor_daily_achievements WHERE account_id=${f.session.user.id}::uuid`;
      assert.equal(rows[0].reader_completed_count, 1n);
    } finally {
      await f.h.close();
    }
  }
});
test("activity_dedup_midnight preserves old receipt day and requires a new ticket for new view", async () => {
  const f = await readingFixture();
  try {
    const next = new Date(f.clock.now());
    next.setUTCHours(23, 59, 55, 0);
    if (next < f.clock.now()) next.setUTCDate(next.getUTCDate() + 1);
    f.clock.advance(next.getTime() - f.clock.now().getTime());
    const r = await f.start({ guest: true }),
      cookie = r.setCookie[0].split(";")[0],
      t = r.body.data.ticket,
      eid = randomUUID();
    f.clock.advance(3000);
    assert.equal(
      (await f.event(t, { guest: true, cookie, eventId: eid })).body.data
        .outcome,
      "counted",
    );
    f.clock.advance(5000);
    await f.event(t, { guest: true, cookie, eventId: eid });
    await f.event(t, { guest: true, cookie });
    assert.equal((await f.metrics()).view_count, 1n);
    const second = await f.start({ guest: true, cookie });
    f.clock.advance(3000);
    await f.event(second.body.data.ticket, { guest: true, cookie });
    assert.equal((await f.metrics()).view_count, 2n);
    assert.equal(
      (
        await f.event(second.body.data.ticket, {
          guest: true,
          cookie,
          kind: "complete",
          endVisible: true,
        })
      ).status,
      400,
    );
    f.clock.advance(7201000);
    assert.equal(
      (await f.event(second.body.data.ticket, { guest: true, cookie })).status,
      410,
    );
  } finally {
    await f.h.close();
  }
});
test("activity_visibility_races reject changed actors and rollback all counters on failure", async () => {
  const f = await readingFixture(),
    other = await createCatalogFixture();
  try {
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    assert.equal(
      (await f.event(t, { token: other.session.accessToken })).status,
      409,
    );
    const metrics = f.h.resolve<any>(CatalogPublicMetricsWriter),
      original = metrics.recordEligibleView.bind(metrics);
    metrics.recordEligibleView = async (...args: any[]) => {
      await original(...args);
      throw new Error("rollback");
    };
    assert.equal((await f.event(t)).status, 503);
    assert.equal((await f.metrics()).view_count, 0n);
    metrics.recordEligibleView = original;
    const events = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM reading_events WHERE work_id=${f.workId}::uuid`;
    assert.equal(events.length, 0);
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { visibility: "hidden" },
    });
    assert.equal((await f.event(t)).status, 404);
    assert.equal((await f.metrics()).view_count, 0n);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
