import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryFixture } from "./helpers";
test("library_atomic_races count one bookmark and serialize competing version changes", async () => {
  const f = await libraryFixture();
  try {
    const results = await Promise.all([
      f.call("bookmark", { expectedVersion: 0 }),
      f.call("bookmark", { expectedVersion: 0 }),
    ]);
    assert.ok(results.every((r) => r.status === 200));
    let [m] = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    assert.equal(m.bookmark_count, 1n);
    const a = await Promise.all([
      f.call("rate", { expectedVersion: 1, rating: 8 }),
      f.call("unbookmark", { expectedVersion: 1 }),
    ]);
    assert.equal(a.filter((r) => r.status === 200).length, 1);
    assert.equal(a.filter((r) => r.status === 409).length, 1);
    const w = await f.work();
    const d = await f.command("DELETE", `/works/${f.workId}`, {
      expectedVersion: w.version,
      confirmationTitle: w.title,
    });
    assert.equal(d.status, 200);
    assert.equal(
      (await f.call("bookmark", { expectedVersion: 0 })).status,
      404,
    );
    const rows = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM user_work_states WHERE work_id=${f.workId}::uuid`;
    assert.equal(rows.length, 0);
  } finally {
    await f.h.close();
  }
});
test("library rollback keeps state and metrics atomic; Hide before admission wins", async () => {
  const f = await libraryFixture();
  try {
    const { CatalogPublicMetricsWriter } =
      await import("../../src/features/catalog/public-metrics-writer");
    const metrics = f.h.resolve<any>(CatalogPublicMetricsWriter),
      original = metrics.bookmarkDelta.bind(metrics);
    metrics.bookmarkDelta = async (...args: any[]) => {
      await original(...args);
      throw new Error("injected rollback");
    };
    assert.equal(
      (await f.call("bookmark", { expectedVersion: 0 })).status,
      503,
    );
    assert.equal((await f.call("read")).body.data.version, 0);
    const rows = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    assert.equal(rows.length, 0);
    metrics.bookmarkDelta = original;
    const { CatalogPublicReaderAccess } =
      await import("../../src/features/catalog/public-reader-access");
    const access = f.h.resolve<any>(CatalogPublicReaderAccess),
      lock = access.lockPublic.bind(access);
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((r) => (enter = r)),
      gate = new Promise<void>((r) => (release = r));
    access.lockPublic = async (...args: any[]) => {
      enter();
      await gate;
      return lock(...args);
    };
    const reading = f.call("bookmark", { expectedVersion: 0 });
    try {
      await Promise.race([
        entered,
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("barrier timeout")), 3000),
        ),
      ]);
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { visibility: "hidden" },
      });
      release();
      assert.equal((await reading).status, 404);
    } finally {
      release();
      access.lockPublic = lock;
      await reading;
    }
  } finally {
    await f.h.close();
  }
});
