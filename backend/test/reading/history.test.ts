import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "./helpers";
import { createSessionFixture } from "../helpers/session-fixture";
test("history_identity_isolation and monotonic progress never generate achievements", async () => {
  const f = await readingFixture();
  try {
    const path = `/api/v1/me/history/${f.workId}`;
    const save = (percent: number, eventId = randomUUID(), extra = {}) =>
      f.h.request({
        method: "PUT",
        path,
        token: f.session.accessToken,
        body: { chapterId: f.chapter.id, percent, eventId, ...extra },
      });
    assert.equal((await f.h.request({ method: "GET", path })).status, 401);
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .body.data,
      null,
    );
    const id = randomUUID();
    const a = await save(80, id);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    assert.equal(a.body.data.percent, 80);
    f.clock.advance(1000);
    assert.equal((await save(20)).body.data.percent, 80);
    const before = (
      await f.h.request({ method: "GET", path, token: f.session.accessToken })
    ).body.data;
    assert.equal(
      (await save(80, id)).body.data.updatedAt,
      a.body.data.updatedAt,
    );
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .body.data.updatedAt,
      before.updatedAt,
    );
    assert.equal((await save(81, id)).status, 409);
    assert.equal((await save(100)).body.data.percent, 100);
    assert.equal((await f.metrics()).view_count, 0n);
    assert.equal((await save(-1)).status, 400);
    assert.equal((await save(100.1)).status, 400);
    assert.equal(
      (await save(50, randomUUID(), { accountId: randomUUID() })).status,
      400,
    );
    const other = await createSessionFixture();
    try {
      assert.equal(
        (
          await f.h.request({
            method: "GET",
            path,
            token: other.session.accessToken,
          })
        ).body.data,
        null,
      );
    } finally {
      await other.h.close();
    }
    const list = await f.h.request({
      method: "GET",
      path: "/api/v1/me/history",
      token: f.session.accessToken,
    });
    assert.equal(list.status, 200);
    assert.ok(list.body.data.items.some((x: any) => x.workId === f.workId));
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { visibility: "hidden" },
    });
    assert.equal((await save(50)).status, 404);
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .status,
      404,
    );
    assert.ok(
      !(
        await f.h.request({
          method: "GET",
          path: "/api/v1/me/history",
          token: f.session.accessToken,
        })
      ).body.data.items.some((x: any) => x.workId === f.workId),
    );
  } finally {
    await f.h.close();
  }
});
test("history_soft_delete excludes entry until restored or saved again", async () => {
  const f = await readingFixture();
  try {
    const path = `/api/v1/me/history/${f.workId}`;
    await f.h.request({
      method: "PUT",
      path,
      token: f.session.accessToken,
      body: { chapterId: f.chapter.id, percent: 50, eventId: randomUUID() },
    });
    await f.h.db.$executeRaw`
      UPDATE reading_history SET deleted_at = ${f.clock.now()} WHERE user_id = ${f.session.user.id}::uuid AND work_id = ${f.workId}::uuid
    `;
    const single = await f.h.request({
      method: "GET",
      path,
      token: f.session.accessToken,
    });
    assert.equal(single.status, 200);
    assert.equal(single.body.data, null);
    const list = await f.h.request({
      method: "GET",
      path: "/api/v1/me/history",
      token: f.session.accessToken,
    });
    assert.ok(!list.body.data.items.some((x: any) => x.workId === f.workId));

    await f.h.request({
      method: "PUT",
      path,
      token: f.session.accessToken,
      body: { chapterId: f.chapter.id, percent: 60, eventId: randomUUID() },
    });
    const afterSave = await f.h.request({
      method: "GET",
      path,
      token: f.session.accessToken,
    });
    assert.equal(afterSave.body.data.percent, 60);
  } finally {
    await f.h.close();
  }
});
test("history_races retain maximum progress and reject wrong chapter relation", async () => {
  const f = await readingFixture();
  try {
    const path = `/api/v1/me/history/${f.workId}`;
    const save = (percent: number, chapterId = f.chapter.id) =>
      f.h.request({
        method: "PUT",
        path,
        token: f.session.accessToken,
        body: { chapterId, percent, eventId: randomUUID() },
      });
    const rs = await Promise.all([save(70), save(90)]);
    assert.ok(
      rs.every((x) => x.status === 200),
      JSON.stringify(rs.map((x) => x.body)),
    );
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .body.data.percent,
      90,
    );
    assert.equal((await save(10, randomUUID())).status, 404);
    await f.h.db
      .$executeRaw`INSERT INTO reading_actor_holds(actor_key,hold_until) VALUES(${`u:${f.session.user.id}`},${new Date(f.clock.now().getTime() + 900000)}) ON CONFLICT(actor_key) DO UPDATE SET hold_until=EXCLUDED.hold_until`;
    assert.equal((await save(95)).status, 200);
  } finally {
    await f.h.close();
  }
});
