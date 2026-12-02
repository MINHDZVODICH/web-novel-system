import { randomUUID } from "node:crypto";
import { rankingsFixture } from "./helpers";
import { READING_RANKING_STATISTICS } from "../../src/shared/contracts/rankings";
import { test } from "node:test";
import assert from "node:assert/strict";
import { peopleBoardFixture } from "./board-fixtures";
test("member_only_boards_use_correct_metric_and_precise_score", async () => {
  const f = await peopleBoardFixture();
  try {
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1/rankings/readers" }))
        .status,
      401,
    );
    const a = await f.get();
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(a.body.data.items.length, 40);
    assert.equal(a.body.data.topEntry.score, "9007199254740993");
    assert.equal(a.body.data.topEntry.metric, "readerCompletedChapters");
    assert.equal(a.headers["cache-control"], "no-store");
    const b = await f.get("authors");
    assert.equal(b.status, 200);
    assert.equal(b.body.data.topEntry.metric, "authorViews");
    assert.equal(b.body.data.topEntry.score, "18014398509481986");
    const old = a.body.data.topEntry.score;
    await f.h.db.actorDailyAchievement.update({
      where: { accountId_day: { accountId: f.persons[0].id, day: f.day } },
      data: { readerCompletedCount: { increment: 1 } },
    });
    const same = await f.get(
      "readers",
      "period=day&snapshot=" + a.body.meta.snapshot,
    );
    assert.equal(same.body.data.topEntry.score, old);
    const fresh = await f.get();
    assert.equal(fresh.body.data.topEntry.score, "9007199254740994");
    const defaults = await f.get("readers", "");
    assert.equal(defaults.body.meta.period, "last_month");
    assert.equal(defaults.body.meta.timezone, "UTC");
    for (const q of [
      "limit=41",
      "limit=0",
      "period=month",
      "period=all",
      "period=day&period=week",
      "contentMode=all",
      "userId=x",
      "cursor=x",
      "q=" + encodeURIComponent("x".repeat(101)),
    ])
      assert.equal((await f.get("readers", q)).status, 400, q);
  } finally {
    await f.close();
  }
});
test("search_preserves_rank_top_and_literal_names_and_cursor_binding", async () => {
  const f = await peopleBoardFixture();
  try {
    const a = await f.get();
    assert.equal(a.status, 200);
    const token = a.body.meta.snapshot,
      base = "period=day&snapshot=" + token;
    const found = await f.get(
      "readers",
      base + "&q=" + encodeURIComponent(f.persons[56].displayName),
    );
    assert.equal(found.body.data.items[0].rank, 57);
    assert.equal(found.body.data.topEntry.id, a.body.data.topEntry.id);
    const last = await f.get(
      "readers",
      base + "&cursor=" + encodeURIComponent(a.body.meta.nextCursor),
    );
    assert.equal(last.body.data.items.length, 20);
    assert.equal(
      new Set([...a.body.data.items, ...last.body.data.items].map((x) => x.id))
        .size,
      60,
    );
    const none = await f.get("readers", base + "&q=missing-name");
    assert.equal(none.body.meta.state, "ready");
    assert.equal(none.body.meta.total, 0);
    assert.ok(none.body.data.topEntry);
    const name = "Tên_%\\ literal";
    await f.h.db.user.update({
      where: { id: f.persons[56].id },
      data: { displayName: name },
    });
    const renamed = await f.get(
      "readers",
      base + "&q=" + encodeURIComponent("_%\\"),
    );
    assert.equal(renamed.body.data.items.length, 1);
    assert.equal(renamed.body.data.items[0].rank, 57);
    assert.equal(renamed.body.data.items[0].name, name);
    assert.equal(
      (
        await f.get(
          "readers",
          base +
            "&q=other&cursor=" +
            encodeURIComponent(a.body.meta.nextCursor),
        )
      ).status,
      400,
    );
    await f.h.db.user.update({
      where: { id: f.persons[0].id },
      data: { status: "locked" },
    });
    const locked = await f.get("readers", base);
    assert.equal(locked.body.data.topEntry.rank, 2);
    assert.equal(locked.body.meta.total, 59);
    assert.ok(!JSON.stringify(locked.body).includes(f.persons[0].email));
    await f.h.db.refreshFamily.update({
      where: { id: f.session.sessionId },
      data: { revokedAt: f.clock.now() },
    });
    assert.equal((await f.get("readers", base)).status, 401);
  } finally {
    await f.close();
  }
});

test("completed_chapter_on_two_days_counts_twice_and_survives_work_delete", async () => {
  const f = await rankingsFixture();
  try {
    const stats = f.h.resolve<any>(READING_RANKING_STATISTICS),
      original = stats.accountScores.bind(stats);
    stats.accountScores = async (...args: any[]) =>
      (await original(...args)).filter(
        (x: any) => x.entityId === f.session.user.id,
      );
    const tuesday = new Date(f.clock.now());
    tuesday.setUTCHours(12, 0, 0, 0);
    tuesday.setUTCDate(
      tuesday.getUTCDate() + ((2 - tuesday.getUTCDay() + 7) % 7),
    );
    if (tuesday < f.clock.now()) tuesday.setUTCDate(tuesday.getUTCDate() + 7);
    f.clock.advance(tuesday.getTime() - f.clock.now().getTime());
    let token = "";
    for (let day = 0; day < 2; day++) {
      if (day) f.clock.advance(86400000);
      const login = await f.h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: {
          login: f.credentials.username,
          password: f.credentials.password,
        },
      });
      assert.equal(login.status, 200);
      token = login.body.data.accessToken;
      const ticket = await f.h.request({
        method: "POST",
        path: `/api/v1/reading/works/${f.workId}/chapters/${f.chapter.id}/tickets`,
        token,
        body: { contentMode: "safe" },
      });
      assert.equal(ticket.status, 201);
      f.clock.advance(3000);
      const completed = await f.event(ticket.body.data.ticket, {
        kind: "complete",
        endVisible: true,
        token,
      });
      assert.equal(completed.body.data.outcome, "counted");
    }
    const get = (suffix = "") =>
      f.h.request({
        method: "GET",
        path: "/api/v1/rankings/readers?period=week" + suffix,
        token,
      });
    const a = await get();
    assert.equal(a.status, 200);
    assert.equal(a.body.data.topEntry.score, "2");
    const w = await f.work(),
      deleted = await f.h.request({
        method: "DELETE",
        path: `/api/v1/works/${f.workId}`,
        token,
        headers: { "Idempotency-Key": randomUUID() },
        body: { confirmationTitle: w.title, expectedVersion: w.version },
      });
    assert.equal(deleted.status, 200);
    const b = await get("&snapshot=" + a.body.meta.snapshot);
    assert.equal(b.body.data.topEntry.score, "2");
    const fresh = await get();
    assert.equal(fresh.body.data.topEntry.score, "2");
  } finally {
    await f.h.close();
  }
});
