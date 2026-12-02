import { createSessionFixture } from "../helpers/session-fixture";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "./helpers";
import { DatabaseService } from "../../src/core/database/database.service";
import { ReadingEventService } from "../../src/features/reading/reading-event.service";
import { ReadingRetentionWorker } from "../../src/features/reading/reading-retention.worker";
import { APP_CONFIG } from "../../src/config/env";
const latch = () => {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  return { promise, release };
};
async function waitLock(db: any, name: string) {
  const deadline = Date.now() + 4000;
  for (;;) {
    const rows =
      await db.$queryRaw`SELECT 1 FROM pg_stat_activity WHERE application_name=${name} AND wait_event_type='Lock'`;
    if (rows.length) return;
    if (Date.now() > deadline) throw new Error("lock barrier timeout " + name);
    await new Promise((r) => setTimeout(r, 10));
  }
}
test("review_reciprocal_completion locks all daily accounts consistently", async () => {
  const a = await readingFixture(),
    b = await readingFixture();
  const gate = latch(),
    held = latch();
  let block: Promise<any> = Promise.resolve(),
    pa: Promise<any> = Promise.resolve(),
    pb: Promise<any> = Promise.resolve();
  try {
    const ticket = async (reader: any, target: any) => {
      const r = await reader.h.request({
        method: "POST",
        path: `/api/v1/reading/works/${target.workId}/chapters/${target.chapter.id}/tickets`,
        token: reader.session.accessToken,
        body: {},
      });
      assert.equal(r.status, 201);
      return r.body.data.ticket;
    };
    const ta = await ticket(a, b),
      tb = await ticket(b, a);
    a.clock.advance(4000);
    b.clock.advance(4000);
    const day = a.clock.now().toISOString().slice(0, 10);
    await a.h.db
      .$executeRaw`INSERT INTO actor_daily_achievements(account_id,day) VALUES(${b.session.user.id}::uuid,${day}::date) ON CONFLICT DO NOTHING`;
    const tagA = "dailyA-" + randomUUID(),
      tagB = "dailyB-" + randomUUID();
    for (const [f, tag] of [
      [a, tagA],
      [b, tagB],
    ] as const) {
      const service = f.h.resolve<ReadingEventService>(ReadingEventService),
        credit = service.credit.bind(service);
      service.credit = async (tx, row) => {
        await tx.$executeRaw`SELECT set_config('application_name',${tag},true)`;
        return credit(tx, row);
      };
    }
    block = a.h.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT account_id FROM actor_daily_achievements WHERE account_id=${b.session.user.id}::uuid AND day=${day}::date FOR UPDATE`;
        held.release();
        await gate.promise;
      },
      { timeout: 15000 },
    );
    await held.promise;
    pa = a.event(ta, { kind: "complete", endVisible: true });
    await waitLock(a.h.db, tagA);
    pb = b.event(tb, { kind: "complete", endVisible: true });
    await waitLock(a.h.db, tagB);
    gate.release();
    await block;
    const responses = await Promise.all([pa, pb]);
    assert.deepEqual(
      responses.map((r) => r.status),
      [200, 200],
      JSON.stringify(responses.map((r) => r.body)),
    );
    assert.equal((await a.metrics()).view_count, 1n);
    assert.equal((await b.metrics()).view_count, 1n);
  } finally {
    gate.release();
    await Promise.allSettled([block, pa, pb]);
    await a.h.close();
    await b.h.close();
  }
});
test("review_retention_and_hard_delete follow work-first order through cyclic ticket FKs", async () => {
  const f = await readingFixture();
  const entered = latch(),
    gate = latch();
  let clean: Promise<any> = Promise.resolve(),
    del: Promise<any> = Promise.resolve();
  let original: any;
  try {
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      distinctPerMinute: 1,
      ipPerMinute: 100000,
    };
    const ticket = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    assert.equal((await f.event(ticket)).body.data.outcome, "quarantined");
    await f.h.db
      .$executeRaw`UPDATE reading_events SET event_at=${new Date(0)} WHERE work_id=${f.workId}::uuid`;
    await f.h.db
      .$executeRaw`UPDATE reading_tickets SET expires_at=${new Date(0)} WHERE work_id=${f.workId}::uuid`;
    const service = f.h.resolve<DatabaseService>(DatabaseService);
    original = service.transaction.bind(service);
    let n = 0;
    const tag = "retire-" + randomUUID();
    service.transaction = ((run: any) => {
      const name = tag + "-" + ++n;
      return original(async (tx: any) => {
        await tx.$executeRaw`SELECT set_config('application_name',${name},true)`;
        const proxy = new Proxy(tx, {
          get(target, key) {
            if (key === "$executeRaw")
              return async (q: any, ...args: any[]) => {
                const sql = Array.isArray(q)
                  ? q.join("")
                  : q.sql || q.text || "";
                const result = await target.$executeRaw(q, ...args);
                if (sql.includes("UPDATE reading_events SET state=")) {
                  entered.release();
                  await gate.promise;
                }
                return result;
              };
            const value = target[key];
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
        return run(proxy);
      });
    }) as any;
    clean = f.h
      .resolve<ReadingRetentionWorker>(ReadingRetentionWorker)
      .runOnce({ limit: 1000 });
    await Promise.race([
      entered.promise,
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("retention barrier timeout")), 4000),
      ),
    ]);
    const w = await f.work();
    del = f.command("DELETE", `/works/${f.workId}`, {
      confirmationTitle: w.title,
      expectedVersion: w.version,
    });
    await waitLock(f.h.db, tag + "-2");
    gate.release();
    const [removed, deleted] = await Promise.all([clean, del]);
    assert.ok(removed.removed > 0);
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(
      await f.h.db.work.findUnique({ where: { id: f.workId } }),
      null,
    );
  } finally {
    gate.release();
    await Promise.allSettled([clean, del]);
    if (original)
      f.h.resolve<DatabaseService>(DatabaseService).transaction = original;
    await f.h.close();
  }
});
test("review_retention keeps a base view while a dependent completion is retained", async () => {
  const f = await readingFixture();
  try {
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    assert.equal((await f.event(t)).body.data.outcome, "counted");
    await f.h.db
      .$executeRaw`INSERT INTO reading_actor_holds(actor_key,hold_until) VALUES(${`u:${f.session.user.id}`},${new Date(f.clock.now().getTime() + 900000)}) ON CONFLICT(actor_key) DO UPDATE SET hold_until=EXCLUDED.hold_until`;
    assert.equal(
      (await f.event(t, { kind: "complete", endVisible: true })).body.data
        .outcome,
      "quarantined",
    );
    const cutoff = f.clock.now().getTime() - 35 * 86400000;
    await f.h.db
      .$executeRaw`UPDATE reading_events SET event_at=CASE WHEN kind='view' THEN ${new Date(cutoff - 1000)}::timestamptz ELSE ${new Date(cutoff + 1000)}::timestamptz END WHERE work_id=${f.workId}::uuid`;
    await f.h
      .resolve<ReadingRetentionWorker>(ReadingRetentionWorker)
      .runOnce({ limit: 1000 });
    const [r] = await f.h.db.$queryRaw<
      any[]
    >`SELECT base_view_event_id FROM reading_events WHERE work_id=${f.workId}::uuid AND kind='complete'`;
    assert.ok(r.base_view_event_id);
  } finally {
    await f.h.close();
  }
});
test("review_history_reads_during_bulk_delete without waiting on its work locks", async () => {
  const f = await readingFixture();
  const held = latch(),
    gate = latch();
  let blocker: Promise<any> = Promise.resolve(),
    del: Promise<any> = Promise.resolve();
  let original: any;
  try {
    const created = await f.create({
      ...f.input,
      title: "Bulk history " + randomUUID(),
    });
    assert.equal(created.status, 201);
    const second = created.body.data.id;
    const c = await f.command("POST", `/works/${second}/chapters`, {
      ...f.chapterInput,
      expectedWorkVersion: 1,
      content: f.content,
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(c.status, 201);
    for (const [w, ch] of [
      [f.workId, f.chapter.id],
      [second, c.body.data.id],
    ])
      assert.equal(
        (
          await f.h.request({
            method: "PUT",
            path: `/api/v1/me/history/${w}`,
            token: f.session.accessToken,
            body: { chapterId: ch, percent: 30, eventId: randomUUID() },
          })
        ).status,
        200,
      );
    const ids = [f.workId, second].sort();
    const rows = await f.h.db.work.findMany({ where: { id: { in: ids } } });
    blocker = f.h.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM works WHERE id=${ids[0]}::uuid OR id=${ids[1]}::uuid ORDER BY id FOR UPDATE`;
        held.release();
        await gate.promise;
      },
      { timeout: 15000 },
    );
    await held.promise;
    const database = f.h.resolve<DatabaseService>(DatabaseService);
    original = database.transaction.bind(database);
    const tag = "bulk-history-" + randomUUID();
    database.transaction = ((run: any) =>
      original(async (tx: any) => {
        await tx.$executeRaw`SELECT set_config('application_name',${tag},true)`;
        return run(tx);
      })) as any;
    del = f.command("POST", "/works/deletions", {
      items: rows.map((w) => ({
        workId: w.id,
        confirmationTitle: w.title,
        expectedVersion: w.version,
      })),
    });
    await waitLock(f.h.db, tag);
    const history = await Promise.race([
      f.h.request({
        method: "GET",
        path: "/api/v1/me/history?limit=1",
        token: f.session.accessToken,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("history blocked behind work locks")),
          4000,
        ),
      ),
    ]);
    assert.equal(history.status, 200);
    assert.equal(history.body.data.total, 2);
    gate.release();
    await blocker;
    const deleted = await del;
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me/history",
          token: f.session.accessToken,
        })
      ).body.data.total,
      0,
    );
  } finally {
    gate.release();
    await Promise.allSettled([blocker, del]);
    if (original)
      f.h.resolve<DatabaseService>(DatabaseService).transaction = original;
    await f.h.close();
  }
});

for (const kind of ["guest-view", "admin-review"] as const)
  test(
    "review_user_fk_order " + kind + " completes before waiting author hide",
    async () => {
      const f = await readingFixture();
      const admin =
        kind === "admin-review" ? await createSessionFixture() : null;
      const entered = latch(),
        gate = latch();
      let reading: Promise<any> = Promise.resolve(),
        hiding: Promise<any> = Promise.resolve(),
        original: any;
      try {
        if (kind === "admin-review") {
          const cfg = f.h.resolve<any>(APP_CONFIG);
          cfg.readingPolicy = {
            ...cfg.readingPolicy,
            distinctPerMinute: 1,
            ipPerMinute: 100000,
          };
          await admin!.h.db.user.update({
            where: { id: admin!.session.user.id },
            data: { role: "admin" },
          });
        }
        const issued = await f.start({ guest: true });
        const ticket = issued.body.data.ticket,
          cookie = issued.setCookie[0].split(";")[0];
        f.clock.advance(3000);
        let eventId: string | undefined;
        if (kind === "admin-review") {
          const q = await f.event(ticket, { guest: true, cookie });
          assert.equal(q.body.data.outcome, "quarantined");
          eventId = q.body.data.eventId;
        }
        const harness = admin?.h || f.h;
        const events =
            harness.resolve<ReadingEventService>(ReadingEventService),
          credit = events.credit.bind(events);
        events.credit = async (tx, row) => {
          entered.release();
          await gate.promise;
          return credit(tx, row);
        };
        reading = admin
          ? admin.h.request({
              method: "POST",
              path: `/api/v1/admin/reading-events/${eventId}/decision`,
              token: admin.session.accessToken,
              body: {
                decision: "accept",
                reason: "FK ordering review",
                expectedVersion: 1,
              },
            })
          : f.event(ticket, { guest: true, cookie });
        await Promise.race([
          entered.promise,
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("credit barrier timeout")), 4000),
          ),
        ]);
        const db = f.h.resolve<DatabaseService>(DatabaseService);
        original = db.transaction.bind(db);
        const tag = "hide-fk-" + randomUUID();
        db.transaction = ((run: any) =>
          original(async (tx: any) => {
            await tx.$executeRaw`SELECT set_config('application_name',${tag},true)`;
            return run(tx);
          })) as any;
        const w = await f.work();
        hiding = f.command("PATCH", `/works/${f.workId}/visibility`, {
          visibility: "hidden",
          expectedVersion: w.version,
        });
        await waitLock(f.h.db, tag);
        gate.release();
        const results = await Promise.all([reading, hiding]);
        assert.deepEqual(
          results.map((r) => r.status),
          [200, 200],
          JSON.stringify(results.map((r) => r.body)),
        );
        assert.equal((await f.metrics()).view_count, 1n);
      } finally {
        gate.release();
        await Promise.allSettled([reading, hiding]);
        if (original)
          f.h.resolve<DatabaseService>(DatabaseService).transaction = original;
        await f.h.close();
        if (admin) await admin.h.close();
      }
    },
  );
