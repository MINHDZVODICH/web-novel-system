import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readingFixture } from "./helpers";
import { ReadingRetentionWorker } from "../../src/features/reading/reading-retention.worker";
test("reading_retention_and_delete preserves totals and daily achievements after cleanup", async () => {
  const f = await readingFixture();
  try {
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    await f.event(t, { kind: "complete", endVisible: true });
    f.clock.advance(36 * 86400000);
    const worker = f.h.resolve<ReadingRetentionWorker>(ReadingRetentionWorker);
    const result = await worker.runOnce({ limit: 1000 });
    assert.ok(result.removed >= 3);
    assert.equal((await f.metrics()).view_count, 1n);
    const [n] = await f.h.db.$queryRaw<
      any[]
    >`SELECT count(*) AS n FROM reading_events WHERE work_id=${f.workId}::uuid`;
    assert.equal(n.n, 0n);
    const [daily] = await f.h.db.$queryRaw<
      any[]
    >`SELECT sum(author_view_count) AS n FROM actor_daily_achievements WHERE account_id=${f.session.user.id}::uuid`;
    assert.equal(Number(daily.n), 1);
    const token = (
      await f.h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: {
          login: f.credentials.username,
          password: f.credentials.password,
        },
      })
    ).body.data.accessToken;
    const w = await f.work();
    const deleted = await f.h.request({
      method: "DELETE",
      path: `/api/v1/works/${f.workId}`,
      token,
      headers: { "Idempotency-Key": randomUUID() },
      body: { confirmationTitle: w.title, expectedVersion: w.version },
    });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal((await f.event(t, { token })).status, 404);
    assert.equal(
      (
        await f.h.db.$queryRaw<
          any[]
        >`SELECT count(*) AS n FROM reading_history WHERE work_id=${f.workId}::uuid`
      )[0].n,
      0n,
    );
  } finally {
    await f.h.close();
  }
});
