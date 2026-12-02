import { test } from "node:test";
import assert from "node:assert/strict";
import { readingFixture } from "./helpers";
import { APP_CONFIG } from "../../src/config/env";
test("review_release preserves original attribution, requires admin and credits exactly once", async () => {
  const f = await readingFixture();
  try {
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      distinctPerMinute: 1,
      ipPerMinute: 100000,
    };
    const ticket = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    const r = await f.event(ticket, { kind: "complete", endVisible: true });
    assert.equal(r.body.data.outcome, "quarantined");
    const rows = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM reading_events WHERE work_id=${f.workId}::uuid ORDER BY kind DESC`;
    const view = rows.find((x) => x.kind === "view"),
      complete = rows.find((x) => x.kind === "complete");
    let token = f.session.accessToken;
    const decide = (id: string, decision = "accept", version = 1) =>
      f.h.request({
        method: "POST",
        path: `/api/v1/admin/reading-events/${id}/decision`,
        token,
        body: {
          decision,
          reason: "Reviewed test activity",
          expectedVersion: version,
        },
      });
    assert.equal((await decide(view.id)).status, 403);
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { role: "admin" },
    });
    assert.equal((await decide(complete.id)).status, 409);
    const queue = await f.h.request({
      method: "GET",
      path: "/api/v1/admin/reading-events?state=quarantined",
      token: f.session.accessToken,
    });
    assert.equal(queue.status, 200);
    assert.ok(queue.body.data.items.some((x: any) => x.id === view.id));
    assert.ok(!JSON.stringify(queue.body.data).includes(ticket));
    f.clock.advance(86400000);
    token = (
      await f.h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: {
          login: f.credentials.username,
          password: f.credentials.password,
        },
      })
    ).body.data.accessToken;
    const accepted = await decide(view.id);
    assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
    assert.equal((await f.metrics()).view_count, 1n);
    assert.equal((await decide(view.id)).status, 200);
    assert.equal((await f.metrics()).view_count, 1n);
    assert.equal((await decide(view.id, "reject", 2)).status, 409);
    assert.equal((await decide(complete.id)).status, 200);
    const [day] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM actor_daily_achievements WHERE account_id=${f.session.user.id}::uuid AND day=${view.day}::date`;
    assert.equal(day.reader_completed_count, 1n);
    assert.equal(day.author_view_count, 1n);
  } finally {
    await f.h.close();
  }
});
