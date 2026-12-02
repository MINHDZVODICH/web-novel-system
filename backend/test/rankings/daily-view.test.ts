import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { rankingsFixture, daily, utcDay } from "./helpers";
import { CatalogPublicMetricsWriter } from "../../src/features/catalog/public-metrics-writer";
import { ReadingRetentionWorker } from "../../src/features/reading/reading-retention.worker";
import { APP_CONFIG } from "../../src/config/env";
test("daily_view_atomic_and_attribution covers novel/comic guest/member retries and rollback", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await rankingsFixture(medium);
    try {
      const t = await f.start({ guest: true }),
        cookie = t.setCookie[0].split(";")[0],
        eventId = randomUUID();
      f.clock.advance(3000);
      const day = utcDay(f.clock.now());
      assert.equal(
        (await f.event(t.body.data.ticket, { guest: true, cookie, eventId }))
          .body.data.outcome,
        "counted",
      );
      assert.equal(await daily(f.h.db, f.workId, day), 1n);
      assert.equal(
        (await f.event(t.body.data.ticket, { guest: true, cookie, eventId }))
          .body.data.outcome,
        "duplicate",
      );
      const member = (await f.start()).body.data.ticket;
      f.clock.advance(3000);
      assert.equal(
        (await f.event(member, { kind: "complete", endVisible: true })).body
          .data.outcome,
        "counted",
      );
      await f.event(member, { kind: "complete", endVisible: true });
      assert.equal(await daily(f.h.db, f.workId, day), 2n);
      const republished = await f.command(
        "POST",
        `/works/${f.workId}/chapters/${f.chapter.id}/publications`,
        {
          expectedVersion: f.chapter.version,
          acceptedGuidelines: true,
          draft: {
            title: "Republished chapter",
            content: f.content,
            sourceMode: medium === "novel" ? "text" : "images",
            policyVersion: 1,
          },
        },
      );
      assert.equal(republished.status, 201, JSON.stringify(republished.body));
      const again = await f.start({ guest: true, cookie });
      f.clock.advance(3000);
      assert.equal(
        (await f.event(again.body.data.ticket, { guest: true, cookie })).body
          .data.outcome,
        "duplicate",
      );
      assert.equal(await daily(f.h.db, f.workId, day), 2n);
      const writer = f.h.resolve<CatalogPublicMetricsWriter>(
        CatalogPublicMetricsWriter,
      );
      await assert.rejects(
        f.h.db.$transaction(async (tx) => {
          await writer.recordEligibleView(tx, f.workId, f.clock.now());
          throw new Error("atomic rollback");
        }),
        /atomic rollback/,
      );
      assert.equal(await daily(f.h.db, f.workId, day), 2n);
      assert.equal((await f.metrics()).view_count, 2n);
    } finally {
      await f.h.close();
    }
  }
});
test("daily_view_duplicate_quarantine_and_accept keeps original UTC day", async () => {
  const f = await rankingsFixture();
  try {
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      distinctPerMinute: 1,
      ipPerMinute: 100000,
    };
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    const old = utcDay(f.clock.now());
    assert.equal(
      (await f.event(t, { kind: "complete", endVisible: true })).body.data
        .outcome,
      "quarantined",
    );
    assert.equal(await daily(f.h.db, f.workId, old), 0n);
    const events = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM reading_events WHERE work_id=${f.workId}::uuid`;
    const view = events.find((x) => x.kind === "view"),
      complete = events.find((x) => x.kind === "complete");
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { role: "admin" },
    });
    f.clock.advance(86400000);
    const login = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: f.credentials.username, password: f.credentials.password },
    });
    assert.equal(login.status, 200);
    const decide = (id: string, decision: string) =>
      f.h.request({
        method: "POST",
        path: `/api/v1/admin/reading-events/${id}/decision`,
        token: login.body.data.accessToken,
        body: { decision, expectedVersion: 1, reason: "UC6.7 test review" },
      });
    assert.equal((await decide(view.id, "accept")).status, 200);
    assert.equal((await decide(view.id, "accept")).status, 200);
    assert.equal((await decide(complete.id, "reject")).status, 200);
    assert.equal(await daily(f.h.db, f.workId, old), 1n);
    assert.equal(await daily(f.h.db, f.workId, utcDay(f.clock.now())), 0n);
  } finally {
    await f.h.close();
  }
});
test("daily_view_retention_and_delete keeps100 day boundary and author achievement", async () => {
  const f = await rankingsFixture();
  try {
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    await f.event(t, { kind: "complete", endVisible: true });
    const at = (n: number) =>
      utcDay(new Date(f.clock.now().getTime() - n * 86400000));
    await f.h.db
      .$executeRaw`INSERT INTO public_work_view_daily_buckets(work_id,day,views) VALUES(${f.workId}::uuid,${at(100)}::date,1),(${f.workId}::uuid,${at(101)}::date,1)`;
    const worker = f.h.resolve<ReadingRetentionWorker>(ReadingRetentionWorker);
    for (let n = 0; n < 5 && (await daily(f.h.db, f.workId, at(101))); n++)
      await worker.runOnce({ limit: 1000 });
    assert.equal(await daily(f.h.db, f.workId, at(100)), 1n);
    assert.equal(await daily(f.h.db, f.workId, at(101)), 0n);
    const score = async () =>
      (
        await f.h.db.$queryRaw<
          any[]
        >`SELECT sum(author_view_count)::text AS n FROM actor_daily_achievements WHERE account_id=${f.session.user.id}::uuid`
      )[0].n;
    const before = await score(),
      w = await f.work();
    const r = await f.h.request({
      method: "DELETE",
      path: `/api/v1/works/${f.workId}`,
      token: f.session.accessToken,
      headers: { "Idempotency-Key": randomUUID() },
      body: { confirmationTitle: w.title, expectedVersion: w.version },
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await daily(f.h.db, f.workId, at(100)), 0n);
    assert.equal(await score(), before);
  } finally {
    await f.h.close();
  }
});
