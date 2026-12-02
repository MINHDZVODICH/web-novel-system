import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
test("ticket_actor_binding issues private opaque capabilities without counting a view", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await createPublishedFixture(medium);
    try {
      const path = `/api/v1/reading/works/${f.workId}/chapters/${f.chapter.id}/tickets`;
      const r = await f.h.request({
        method: "POST",
        path,
        body: { contentMode: "safe" },
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.data.minimumViewAgeMs, 3000);
      assert.equal(
        Date.parse(r.body.data.expiresAt) - f.clock.now().getTime(),
        7200000,
      );
      assert.match(r.setCookie[0], /HttpOnly/);
      assert.match(r.setCookie[0], /SameSite=Lax/);
      const rows = await f.h.db.$queryRaw<
        any[]
      >`SELECT * FROM reading_tickets WHERE work_id=${f.workId}::uuid`;
      assert.equal(rows.length, 1);
      assert.notEqual(rows[0].token_hash, r.body.data.ticket);
      const metrics = await f.h.db.$queryRaw<
        any[]
      >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
      assert.equal(metrics.length, 0);
      assert.equal(
        (
          await f.h.request({
            method: "POST",
            path,
            headers: { Authorization: "Bearer invalid" },
            body: { contentMode: "safe" },
          })
        ).status,
        401,
      );
      assert.equal(
        (
          await f.h.request({
            method: "POST",
            path,
            body: { contentMode: "safe", guestId: "spoof" },
          })
        ).status,
        400,
      );
      const member = await f.h.request({
        method: "POST",
        path,
        token: f.session.accessToken,
        body: { contentMode: "safe" },
      });
      assert.equal(member.status, 201);
      assert.equal(member.setCookie.length, 0);
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { visibility: "hidden" },
      });
      assert.equal(
        (
          await f.h.request({
            method: "POST",
            path,
            token: f.session.accessToken,
            body: { contentMode: "safe" },
          })
        ).status,
        404,
      );
    } finally {
      await f.h.close();
    }
  }
});
