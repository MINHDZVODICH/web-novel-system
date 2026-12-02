import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryFixture } from "./helpers";
import { createCatalogFixture } from "../helpers/catalog-fixture";
import { RatingRefreshWorker } from "../../src/features/library/rating-refresh.worker";
import { CatalogPublicMetricsWriter } from "../../src/features/catalog/public-metrics-writer";
test("rating_generation_race never publishes stale aggregate or loses final removal", async () => {
  const f = await libraryFixture(),
    other = await createCatalogFixture();
  try {
    await f.call("rate", { expectedVersion: 0, rating: 8.7 });
    await f.call(
      "rate",
      { expectedVersion: 0, rating: 9.3 },
      other.session.accessToken,
    );
    const worker = f.h.resolve<RatingRefreshWorker>(RatingRefreshWorker);
    const metrics = f.h.resolve<CatalogPublicMetricsWriter>(
      CatalogPublicMetricsWriter,
    );
    const read = async () => {
      const [r] = await f.h.db.$queryRaw<
        any[]
      >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
      return r;
    };
    let m = await read();
    await worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    m = await read();
    assert.equal(m.rating_sum_tenths, 180n);
    assert.equal(m.rating_count, 2n);
    await f.call("rate", { expectedVersion: 1, rating: 8.8 });
    m = await read();
    const original = metrics.replaceRating.bind(metrics);
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((r) => (enter = r)),
      gate = new Promise<void>((r) => (release = r));
    metrics.replaceRating = async (...args) => {
      enter();
      await gate;
      return original(...args);
    };
    const running = worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    try {
      await Promise.race([
        entered,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("barrier timeout")), 3000),
        ),
      ]);
      const changed = await f.call("rate", { expectedVersion: 2, rating: 10 });
      assert.equal(changed.status, 200);
      release();
      assert.equal(await running, false);
    } finally {
      release();
      metrics.replaceRating = original;
      await running;
    }
    m = await read();
    await worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    m = await read();
    assert.equal(m.rating_sum_tenths, 193n);
    await f.call("unbookmark", { expectedVersion: 3 });
    await f.call(
      "unbookmark",
      { expectedVersion: 1 },
      other.session.accessToken,
    );
    m = await read();
    await worker.refresh({
      workId: f.workId,
      generation: m.rating_dirty_generation,
    });
    m = await read();
    assert.equal(m.rating_count, 0n);
    assert.equal(m.rating_sum_tenths, 0n);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
