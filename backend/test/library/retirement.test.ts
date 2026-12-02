import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryFixture } from "./helpers";
import { RatingRefreshWorker } from "../../src/features/library/rating-refresh.worker";
test("library_retirement_contracts hard delete cascades and account revocation prevents new votes", async () => {
  const f = await libraryFixture();
  try {
    await f.call("rate", { expectedVersion: 0, rating: 8 });
    const worker = f.h.resolve<RatingRefreshWorker>(RatingRefreshWorker);
    await assert.rejects(() => worker.runOnce({ limit: 0 }));
    const w = await f.work();
    assert.equal(
      (
        await f.command("DELETE", `/works/${f.workId}`, {
          expectedVersion: w.version,
          confirmationTitle: w.title,
        })
      ).status,
      200,
    );
    for (const table of ["user_work_states", "public_work_metrics"]) {
      const rows = await f.h.db.$queryRawUnsafe<any[]>(
        "SELECT * FROM " + table + " WHERE work_id=$1::uuid",
        f.workId,
      );
      assert.equal(rows.length, 0);
    }
    assert.equal(
      (await f.call("rate", { expectedVersion: 0, rating: 9 })).status,
      404,
    );
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { status: "locked" },
    });
    assert.equal(
      (await f.call("rate", { expectedVersion: 0, rating: 9 })).status,
      401,
    );
  } finally {
    await f.h.close();
  }
});
