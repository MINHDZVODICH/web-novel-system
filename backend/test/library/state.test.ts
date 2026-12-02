import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryFixture } from "./helpers";
test("library_versions_and_noops preserve independent fields and tombstones", async () => {
  const f = await libraryFixture();
  try {
    let r = await f.call("read");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data, {
      workId: f.workId,
      bookmarked: false,
      status: null,
      rating: null,
      version: 0,
    });
    r = await f.call("bookmark", { expectedVersion: 0 });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    let s = r.body.data;
    assert.equal(s.version, 1);
    assert.equal(s.status, "planning");
    assert.deepEqual(
      (await f.call("bookmark", { expectedVersion: 0 })).body.data,
      s,
    );
    r = await f.call("rate", { expectedVersion: 1, rating: 8.7 });
    assert.equal(r.status, 200);
    s = r.body.data;
    assert.equal(s.rating, 8.7);
    assert.equal(
      (await f.call("rate", { expectedVersion: 0, rating: 9 })).status,
      409,
    );
    await f.h.db
      .$executeRaw`UPDATE user_work_states SET status='reading' WHERE work_id=${f.workId}::uuid`;
    r = await f.call("bookmark", { expectedVersion: s.version });
    assert.equal(r.body.data.status, "reading");
    assert.equal(r.body.data.rating, 8.7);
    r = await f.call("rate", { expectedVersion: s.version, rating: null });
    assert.equal(r.body.data.bookmarked, true);
    s = r.body.data;
    r = await f.call("unbookmark", { expectedVersion: s.version });
    assert.equal(r.body.data.rating, null);
    assert.equal(r.body.data.bookmarked, false);
    s = r.body.data;
    r = await f.call("rate", { expectedVersion: s.version, rating: 9.3 });
    assert.equal(r.body.data.status, "planning");
    assert.equal(r.body.data.rating, 9.3);
    s = r.body.data;
    await f.call("unbookmark", { expectedVersion: s.version });
    const m = await f.h.db.$queryRaw<
      any[]
    >`SELECT * FROM public_work_metrics WHERE work_id=${f.workId}::uuid`;
    assert.equal(m[0].bookmark_count, 0n);
    for (const rating of [0.9, 10.1, 8.75, "9"])
      assert.equal(
        (await f.call("rate", { expectedVersion: 0, rating })).status,
        400,
      );
    assert.equal(
      (
        await f.call("bookmark", {
          expectedVersion: 0,
          ownerId: f.session.user.id,
        })
      ).status,
      400,
    );
  } finally {
    await f.h.close();
  }
});
