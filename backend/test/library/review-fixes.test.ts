import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { RatingRefreshWorker } from "../../src/features/library/rating-refresh.worker";
import { readingFixture } from "../reading/helpers";
import { createSessionFixture } from "../helpers/session-fixture";
test("review_rating_cycle drains more than one batch and visits failed work only once", async () => {
  const jobs = Array.from({ length: 205 }, () => ({
    workId: randomUUID(),
    generation: 1n,
  })).sort((a, b) => a.workId.localeCompare(b.workId));
  const seen: string[] = [];
  const metrics = {
    dirtyRatings: async (limit: number, after?: string) =>
      jobs.filter((j) => !after || j.workId > after).slice(0, limit),
  };
  const worker = new RatingRefreshWorker(
    {} as any,
    metrics as any,
    {} as any,
    {} as any,
  );
  worker.refresh = async (j) => {
    seen.push(j.workId);
    return j.workId !== jobs[0].workId;
  };
  const result = await (worker as any).runCycle({ batchSize: 100 });
  assert.equal(seen.length, 205);
  assert.equal(new Set(seen).size, 205);
  assert.deepEqual(result, { refreshed: 204, stale: 1 });
});
test("review_account_cascade reconciles bookmark and rating contributions atomically", async () => {
  const f = await readingFixture(),
    reader = await createSessionFixture();
  try {
    const vote = await f.h.request({
      method: "PUT",
      path: `/api/v1/me/ratings/${f.workId}`,
      token: reader.session.accessToken,
      body: { expectedVersion: 0, rating: 9 },
    });
    assert.equal(vote.status, 200);
    const worker = f.h.resolve<RatingRefreshWorker>(RatingRefreshWorker);
    let [m] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    await worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    await reader.h.db.$transaction(async (tx) => {
      await tx.refreshToken.deleteMany({
        where: { family: { userId: reader.session.user.id } },
      });
      await tx.refreshFamily.deleteMany({
        where: { userId: reader.session.user.id },
      });
      await tx.credentialOperation.deleteMany({
        where: { userId: reader.session.user.id },
      });
      await tx.user.delete({ where: { id: reader.session.user.id } });
    });
    [m] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    assert.equal(m.bookmark_count, 0n);
    assert.ok(m.rating_dirty_generation > m.rating_published_generation);
    await worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    const [after] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    assert.equal(after.rating_count, 0n);
    assert.equal(after.rating_sum_tenths, 0n);
  } finally {
    await f.h.close();
    await reader.h.close();
  }
});
