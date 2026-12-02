import { test } from "node:test";
import assert from "node:assert/strict";
import { rankingsFixture, daily, utcDay } from "./helpers";
import { peopleBoardFixture, workBoardFixture } from "./board-fixtures";
import { createHttpHarness } from "../helpers/http-harness";
import { APP_CONFIG } from "../../src/config/env";
import {
  CATALOG_RANKING_ACCESS,
  READING_RANKING_STATISTICS,
} from "../../src/shared/contracts/rankings";
import { ReadingEventService } from "../../src/features/reading/reading-event.service";
import { ReadingRetentionWorker } from "../../src/features/reading/reading-retention.worker";
const monthEnd = (now: Date) =>
  new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 40),
  );
async function login(f: any) {
  const r = await f.h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: {
      login: f.credentials?.username ?? f.input.username,
      password: f.credentials?.password ?? f.input.password,
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data.accessToken as string;
}

test("late_month_accept_credits_original_month_once_and_only_new_snapshots_change", async () => {
  const f = await rankingsFixture();
  try {
    f.clock.advance(
      monthEnd(f.clock.now()).getTime() - f.clock.now().getTime(),
    );
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { role: "admin" },
    });
    const token = await login(f);
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = {
      ...cfg.readingPolicy,
      distinctPerMinute: 1,
      ipPerMinute: 100000,
    };
    const ticket = await f.h.request({
      method: "POST",
      path: `/api/v1/reading/works/${f.workId}/chapters/${f.chapter.id}/tickets`,
      token,
      body: { contentMode: "safe" },
    });
    assert.equal(ticket.status, 201);
    f.clock.advance(3000);
    const oldDay = utcDay(f.clock.now());
    const event = await f.event(ticket.body.data.ticket, {
      token,
      kind: "complete",
      endVisible: true,
    });
    assert.equal(event.body.data.outcome, "quarantined");
    const events = await f.h.db.$queryRaw<
      any[]
    >`SELECT id,kind FROM reading_events WHERE work_id=${f.workId}::uuid`;
    assert.equal(events.length, 2);
    const works = f.h.resolve<any>(CATALOG_RANKING_ACCESS),
      stats = f.h.resolve<any>(READING_RANKING_STATISTICS);
    const originalWorks = works.workCandidates.bind(works),
      originalStats = stats.accountScores.bind(stats);
    works.workCandidates = async (...args: any[]) =>
      (await originalWorks(...args)).filter(
        (r: any) => r.entityId === f.workId,
      );
    works.coverageFrom = async () => new Date(0);
    stats.accountScores = async (...args: any[]) =>
      (await originalStats(...args)).filter(
        (r: any) => r.entityId === f.session.user.id,
      );
    f.clock.advance(60000);
    assert.notEqual(utcDay(f.clock.now()).slice(0, 7), oldDay.slice(0, 7));
    const get = (board: string, suffix = "") =>
      f.h.request({
        method: "GET",
        path: `/api/v1/rankings/${board}?period=last_month${suffix}`,
        token,
      });
    const boards = ["readers", "authors", "works"];
    const before = [];
    for (const board of boards) {
      const r = await get(board);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.body.data.topEntry, null);
      before.push(r.body);
    }
    for (const kind of ["view", "complete"]) {
      const id = events.find((r) => r.kind === kind)!.id;
      for (let attempt = 0; attempt < 2; attempt++) {
        const accepted = await f.h.request({
          method: "POST",
          path: `/api/v1/admin/reading-events/${id}/decision`,
          token,
          body: {
            decision: "accept",
            expectedVersion: 1,
            reason: "Month boundary regression",
          },
        });
        assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
      }
    }
    assert.equal(await daily(f.h.db, f.workId, oldDay), 1n);
    assert.equal(await daily(f.h.db, f.workId, utcDay(f.clock.now())), 0n);
    for (const [i, board] of boards.entries()) {
      const old = await get(board, "&snapshot=" + before[i].meta.snapshot);
      assert.equal(old.status, 200);
      assert.equal(old.body.data.topEntry, null);
      assert.equal(old.body.meta.asOf, before[i].meta.asOf);
      const fresh = await get(board);
      assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
      assert.equal(fresh.body.data.topEntry.score, "1");
      assert.equal(
        fresh.body.data.topEntry.id,
        board === "works" ? f.workId : f.session.user.id,
      );
    }
  } finally {
    await f.h.close();
  }
});

test("http_cursor_survives_restart_and_utc_month_midnight_with_original_window", async () => {
  const f = await peopleBoardFixture(3);
  let next: Awaited<ReturnType<typeof createHttpHarness>> | undefined;
  let closed = false;
  try {
    f.clock.advance(
      monthEnd(f.clock.now()).getTime() - f.clock.now().getTime(),
    );
    const day = new Date(utcDay(f.clock.now()));
    await f.h.db.actorDailyAchievement.updateMany({
      where: { accountId: { in: f.persons.map((p) => p.id) } },
      data: { day },
    });
    const token = await login(f);
    const first = await f.get("readers", "period=day&limit=1", token);
    assert.equal(first.status, 200);
    const cfg = f.h.resolve<any>(APP_CONFIG);
    await f.h.close();
    closed = true;
    f.clock.advance(60000);
    next = await createHttpHarness({
      clock: f.clock,
      credentialProvider: f.provider,
      overrides: [{ provide: APP_CONFIG, useValue: cfg }],
    });
    const read = (suffix: string) =>
      next!.request({
        method: "GET",
        path: "/api/v1/rankings/readers?period=day&limit=1" + suffix,
        token,
      });
    let cursor = first.body.meta.nextCursor;
    const ids = [first.body.data.items[0].id];
    for (let i = 1; i < 3; i++) {
      const page = await read(
        "&snapshot=" +
          first.body.meta.snapshot +
          "&cursor=" +
          encodeURIComponent(cursor),
      );
      assert.equal(page.status, 200, JSON.stringify(page.body));
      for (const key of ["periodStart", "periodEnd", "asOf", "expiresAt"])
        assert.equal(page.body.meta[key], first.body.meta[key], key);
      ids.push(page.body.data.items[0].id);
      cursor = page.body.meta.nextCursor;
      assert.equal(page.body.meta.hasNext, i < 2);
    }
    assert.deepEqual(
      ids,
      f.persons.map((p) => p.id),
    );
    assert.equal(cursor, null);
    const fresh = await read("");
    assert.equal(fresh.status, 200);
    assert.equal(
      fresh.body.meta.periodStart.slice(0, 10),
      utcDay(f.clock.now()),
    );
    assert.notEqual(fresh.body.meta.periodStart, first.body.meta.periodStart);
  } finally {
    if (next) {
      await next.db.user.deleteMany({
        where: { id: { in: f.persons.map((p) => p.id) } },
      });
      await next.close();
    }
    if (!closed) await f.close();
  }
});

for (const subject of ["owner", "requester"] as const) {
  test(`account_${subject}_locked_during_cover_signing_is_revalidated`, async () => {
    const f = await workBoardFixture();
    try {
      const original = f.port.cover.bind(f.port);
      let changed = false;
      const id =
        subject === "owner" ? f.all[1].session.user.id : f.session.user.id;
      f.port.cover = async (w: any) => {
        if (!changed) {
          changed = true;
          await f.h.db.user.update({
            where: { id },
            data: { status: "locked" },
          });
        }
        return original(w);
      };
      const r = await f.get();
      if (subject === "requester") {
        assert.equal(r.status, 401, JSON.stringify(r.body));
        assert.equal(r.body.success, false);
        assert.equal(r.body.data, undefined);
      } else {
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(
          r.body.data.items.find((x: any) => x.id === f.ids[1]).author,
          null,
        );
        assert.equal(r.body.meta.total, 3);
      }
    } finally {
      await f.close();
    }
  });
}

function gate() {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  return { promise, release };
}
test("daily_retention_concurrent_with_activity_preserves_atomic_current_counters", async () => {
  const f = await rankingsFixture();
  const entered = gate(),
    release = gate();
  let writing: Promise<any> = Promise.resolve();
  let original: any;
  try {
    const ticket = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    const oldDay = utcDay(new Date(f.clock.now().getTime() - 101 * 86400000));
    await f.h.db
      .$executeRaw`INSERT INTO public_work_view_daily_buckets(work_id,day,views) VALUES(${f.workId}::uuid,${oldDay}::date,1)`;
    const eventService = f.h.resolve<ReadingEventService>(ReadingEventService);
    original = eventService.credit.bind(eventService);
    eventService.credit = async (tx, row) => {
      await original(tx, row);
      const [lock] = await tx.$queryRaw<
        any[]
      >`SELECT 1 FROM pg_locks WHERE pid=pg_backend_pid() AND relation='works'::regclass AND granted`;
      assert.ok(
        lock,
        "activity owns its work lock before retention attempts cleanup",
      );
      entered.release();
      await release.promise;
    };
    writing = f.event(ticket, { kind: "complete", endVisible: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        entered.promise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("writer barrier timeout")),
            4000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    const worker = f.h.resolve<ReadingRetentionWorker>(ReadingRetentionWorker);
    // A separate real transaction executes while the writer holds its work row.
    await worker.runOnce({ limit: 1000 });
    assert.equal(
      await daily(f.h.db, f.workId, oldDay),
      1n,
      "SKIP LOCKED leaves the active work for another run",
    );
    assert.equal(
      await daily(f.h.db, f.workId, utcDay(f.clock.now())),
      0n,
      "uncommitted credit is invisible",
    );
    release.release();
    const response = await writing;
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.data.outcome, "counted");
    for (let i = 0; i < 5 && (await daily(f.h.db, f.workId, oldDay)); i++)
      await worker.runOnce({ limit: 1000 });
    assert.equal(await daily(f.h.db, f.workId, oldDay), 0n);
    assert.equal(await daily(f.h.db, f.workId, utcDay(f.clock.now())), 1n);
    assert.equal((await f.metrics()).view_count, 1n);
    const [scores] = await f.h.db.$queryRaw<
      any[]
    >`SELECT sum(reader_completed_count)::text AS reader,sum(author_view_count)::text AS author FROM actor_daily_achievements WHERE account_id=${f.session.user.id}::uuid`;
    assert.deepEqual(scores, { reader: "1", author: "1" });
  } finally {
    release.release();
    await Promise.allSettled([writing]);
    if (original)
      f.h.resolve<ReadingEventService>(ReadingEventService).credit = original;
    await f.h.close();
  }
});
