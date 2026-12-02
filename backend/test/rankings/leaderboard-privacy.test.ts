import { test } from "node:test";
import assert from "node:assert/strict";
import { workBoardFixture } from "./board-fixtures";
test("pages_revalidate_without_losing_lookahead_when_entire_page_hides", async () => {
  const f = await workBoardFixture();
  try {
    const original = f.port.cover.bind(f.port);
    let changed = false;
    f.port.cover = async (w: any) => {
      if (!changed) {
        changed = true;
        await f.h.db.work.updateMany({
          where: { id: { in: f.ids.slice(0, 2) } },
          data: { visibility: "hidden" },
        });
      }
      return original(w);
    };
    const r = await f.get();
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.items.length, 0);
    assert.equal(r.body.meta.hasNext, true);
    assert.equal(r.body.meta.total, 1);
    assert.equal(r.body.data.topEntry.id, f.ids[2]);
    assert.equal(r.body.data.topEntry.rank, 3);
    assert.ok(!JSON.stringify(r.body).includes(f.prefix + " 0"));
    assert.ok(!JSON.stringify(r.body).includes(f.prefix + " 1"));
    const next = await f.get(
      "period=day&limit=2&snapshot=" +
        r.body.meta.snapshot +
        "&cursor=" +
        encodeURIComponent(r.body.meta.nextCursor),
    );
    assert.equal(next.status, 200);
    assert.deepEqual(
      next.body.data.items.map((x: any) => x.id),
      [f.ids[2]],
    );
    assert.equal(next.body.meta.hasNext, false);
  } finally {
    await f.close();
  }
});
test("post_signing_visibility_races_fail_closed_after_two_top_changes", async () => {
  const f = await workBoardFixture();
  try {
    const original = f.port.cover.bind(f.port);
    const changed = new Set<string>();
    f.port.cover = async (w: any) => {
      if (!changed.has(w.id)) {
        changed.add(w.id);
        await f.h.db.work.update({
          where: { id: w.id },
          data: { visibility: "hidden" },
        });
      }
      return original(w);
    };
    // Only top is prepared when q does not match any row; two mutations leave another unprepared top.
    const r = await f.get("period=day&limit=1&q=not-a-name");
    assert.equal(r.status, 503, JSON.stringify(r.body));
    assert.equal(r.body.success, false);
  } finally {
    await f.close();
  }
});
test("featured_safe_mode_and_current_titles_are_not_snapshot_metadata", async () => {
  const f = await workBoardFixture();
  try {
    const r = await f.get();
    assert.equal(r.status, 200);
    assert.equal(r.body.data.items[1].medium, "comic");
    assert.equal(r.body.data.items[0].metric, "workViews");
    await f.h.db.work.update({
      where: { id: f.ids[0] },
      data: {
        effectiveContentRating: "mature",
        title: "Private title sentinel",
      },
    });
    const safe = await f.get(
      "period=day&limit=2&snapshot=" + r.body.meta.snapshot,
    );
    assert.equal(safe.status, 200);
    assert.ok(!JSON.stringify(safe.body).includes("Private title sentinel"));
    assert.equal(safe.body.meta.total, 2);
    assert.equal(
      (
        await f.get(
          "period=day&limit=2&contentMode=all&snapshot=" + r.body.meta.snapshot,
        )
      ).status,
      409,
    );
    const all = await f.get("period=day&limit=2&contentMode=all");
    assert.equal(all.status, 200);
    assert.equal(all.body.data.topEntry.name, "Private title sentinel");
    assert.ok(!JSON.stringify(all.body).includes(f.credentials.email));
  } finally {
    await f.close();
  }
});

for (const mutation of ["rename", "unhide"] as const) {
  test(`final_revalidation_does_not_skip_new_${mutation}_match_inside_page`, async () => {
    const f = await workBoardFixture();
    try {
      const seed = await f.get();
      assert.equal(seed.status, 200);
      await f.h.db.work.update({
        where: { id: f.ids[0] },
        data:
          mutation === "rename"
            ? { title: "Unmatched sentinel" }
            : { visibility: "hidden" },
      });
      const original = f.port.cover.bind(f.port);
      let changed = false;
      f.port.cover = async (w: any) => {
        if (!changed) {
          changed = true;
          await f.h.db.work.update({
            where: { id: f.ids[0] },
            data:
              mutation === "rename"
                ? { title: f.prefix + " restored" }
                : { visibility: "public" },
          });
        }
        return original(w);
      };
      const base =
        "period=day&limit=2&snapshot=" +
        seed.body.meta.snapshot +
        "&q=" +
        encodeURIComponent(f.prefix);
      const first = await f.get(base);
      assert.equal(first.status, 200, JSON.stringify(first.body));
      assert.deepEqual(
        first.body.data.items.map((x: any) => x.id),
        f.ids.slice(0, 2),
      );
      assert.equal(first.body.meta.hasNext, true);
      const next = await f.get(
        base + "&cursor=" + encodeURIComponent(first.body.meta.nextCursor),
      );
      assert.equal(next.status, 200, JSON.stringify(next.body));
      assert.deepEqual(
        next.body.data.items.map((x: any) => x.id),
        [f.ids[2]],
      );
      assert.equal(next.body.meta.hasNext, false);
    } finally {
      await f.close();
    }
  });
}
