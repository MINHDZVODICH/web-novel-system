import { test } from "node:test";
import assert from "node:assert/strict";
import { APP_CONFIG } from "../../src/config/env";
import { readingFixture } from "./helpers";
function alignClockToMinuteStart(clock: {
  now(): Date;
  advance(ms: number): void;
}) {
  const rem = clock.now().getTime() % 60000;
  if (rem !== 0) clock.advance(60000 - rem);
}
test("activity_abuse_limits persist quota decisions and never block public reading", async () => {
  const f = await readingFixture();
  try {
    alignClockToMinuteStart(f.clock);
    const config = f.h.resolve<any>(APP_CONFIG);
    config.readingPolicy = {
      ...config.readingPolicy,
      ticketsPerMinute: 2,
      eventsPerMinute: 2,
      ipPerMinute: 100000,
    };
    const t = await f.start();
    assert.equal(t.status, 201);
    assert.equal((await f.start()).status, 201);
    const blocked = await f.start();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers["retry-after"]) >= 1);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${f.chapter.id}`,
        })
      ).status,
      200,
    );
    await f.event(t.body.data.ticket);
    await f.event(t.body.data.ticket);
    assert.equal((await f.event(t.body.data.ticket)).status, 429);
    f.clock.advance(60001);
    assert.equal((await f.start()).status, 201);
    assert.equal((await f.event(t.body.data.ticket)).status, 200);
  } finally {
    await f.h.close();
  }
});
test("distinct chapter bursts quarantine new activity without banning or crediting it", async () => {
  const f = await readingFixture();
  try {
    alignClockToMinuteStart(f.clock);
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      distinctPerMinute: 2,
      ipPerMinute: 100000,
      holdSeconds: 10,
    };
    const a = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    assert.equal((await f.event(a)).body.data.outcome, "counted");
    const w = await f.work();
    const c = await f.createChapter({
      ...f.chapterInput,
      title: "Second public chapter",
      expectedWorkVersion: w.version,
      content: f.content,
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(c.status, 201);
    const b = (await f.start({ chapterId: c.body.data.id })).body.data.ticket;
    f.clock.advance(3000);
    const r = await f.event(b);
    assert.equal(r.body.data.outcome, "quarantined");
    assert.equal((await f.metrics()).view_count, 1n);
    f.clock.advance(11000);
    assert.equal((await f.event(b)).body.data.outcome, "quarantined");
    assert.equal(
      (
        await f.h.db.user.findUniqueOrThrow({
          where: { id: f.session.user.id },
        })
      ).status,
      "active",
    );
  } finally {
    await f.h.close();
  }
});
