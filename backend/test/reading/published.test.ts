import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
test("published_read_races protect safe mode and recheck visibility after signing comic pages", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await createPublishedFixture(medium);
    try {
      const path = `/api/v1/reading/works/${f.workId}/chapters/1`;
      const original = await f.h.request({ method: "GET", path });
      assert.equal(original.status, 200);
      assert.equal(original.headers["cache-control"], "no-store");
      assert.equal(original.setCookie.length, 0);
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { effectiveContentRating: "mature" },
      });
      assert.equal((await f.h.request({ method: "GET", path })).status, 404);
      assert.equal(
        (await f.h.request({ method: "GET", path: path + "?contentMode=all" }))
          .status,
        200,
      );
      await f.h.db.work.update({
        where: { id: f.workId },
        data: { effectiveContentRating: "safe" },
      });
      if (medium === "comic") {
        const sign = f.storage.signAccess.bind(f.storage);
        f.storage.signAccess = async (...args) => {
          await f.h.db.work.update({
            where: { id: f.workId },
            data: { visibility: "hidden" },
          });
          return sign(...args);
        };
        assert.equal((await f.h.request({ method: "GET", path })).status, 404);
      } else {
        const { expectedWorkVersion, ...draft } = f.chapterInput;
        await f.command(
          "PATCH",
          `/works/${f.workId}/chapters/${f.chapter.id}/draft`,
          {
            ...draft,
            title: "Private draft title",
            content: { kind: "text", body: "SECRET DRAFT" },
            expectedVersion: f.chapter.version,
          },
        );
        const read = await f.h.request({ method: "GET", path });
        assert.equal(read.body.data.body, (f.content as any).body);
        assert.notEqual(read.body.data.title, "Private draft title");
        assert.equal(read.body.data.previous, null);
        assert.equal(read.body.data.next, null);
      }
    } finally {
      await f.h.close();
    }
  }
});
test("numeric reading resolves chapter and neighbors in one snapshot during insertion", async () => {
  const f = await createPublishedFixture();
  try {
    const { ChaptersPublishedReadingAccess } =
      await import("../../src/features/chapters/published-reading-access");
    const port = f.h.resolve<any>(ChaptersPublishedReadingAccess),
      original = port.read.bind(port);
    let once = true;
    port.read = async (...args: any[]) => {
      const result = await original(...args);
      if (once) {
        once = false;
        const w = await f.work();
        const inserted = await f.createChapter({
          ...f.chapterInput,
          title: "New first chapter",
          number: 1,
          expectedWorkVersion: w.version,
          content: f.content,
          publication: { kind: "now", acceptedGuidelines: true },
        });
        assert.equal(inserted.status, 201, JSON.stringify(inserted.body));
      }
      return result;
    };
    const path = `/api/v1/reading/works/${f.workId}/chapters/1`;
    const r = await f.h.request({ method: "GET", path });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.id, f.chapter.id);
    assert.equal(r.body.data.number, 1);
    assert.equal(r.body.data.next, null);
    const next = await f.h.request({ method: "GET", path });
    assert.notEqual(next.body.data.id, f.chapter.id);
  } finally {
    await f.h.close();
  }
});
