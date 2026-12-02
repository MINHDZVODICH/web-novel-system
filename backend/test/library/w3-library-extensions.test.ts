import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createSessionFixture } from "../helpers/session-fixture";

test("library list, stats, atomic batch, import/export, and history delete/restore", async () => {
  const f = await createPublishedFixture();
  const f2 = await createPublishedFixture();
  const other = await createSessionFixture();
  try {
    // Fake bearer denied on new endpoints
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me/bookmarks",
          token: "user-victim",
        })
      ).status,
      401,
    );

    // Atomic batch upsert & rollback on missing work
    const badBatch = await f.h.request({
      method: "POST",
      path: "/api/v1/me/bookmark-batches",
      token: f.session.accessToken,
      body: {
        operations: [
          {
            workId: f.workId,
            action: "upsert",
            status: "reading",
            rating: 8.5,
          },
          {
            workId: randomUUID(),
            action: "upsert",
            status: "reading",
            rating: null,
          },
        ],
      },
    });
    assert.equal(badBatch.status, 404);
    const afterRollback = await f.h.request({
      method: "GET",
      path: "/api/v1/me/bookmarks",
      token: f.session.accessToken,
    });
    assert.equal(afterRollback.status, 200);
    assert.equal(afterRollback.body.data.length, 0);

    // Valid batch upsert
    const okBatch = await f.h.request({
      method: "POST",
      path: "/api/v1/me/bookmark-batches",
      token: f.session.accessToken,
      body: {
        operations: [
          {
            workId: f.workId,
            action: "upsert",
            status: "reading",
            rating: 8.5,
          },
          {
            workId: f2.workId,
            action: "upsert",
            status: "completed",
            rating: 9.5,
          },
        ],
      },
    });
    assert.equal(okBatch.status, 200, JSON.stringify(okBatch.body));
    assert.equal(okBatch.body.data.updatedCount, 2);

    // List + filter + stats + export
    const listRes = await f.h.request({
      method: "GET",
      path: "/api/v1/me/bookmarks?status=reading",
      token: f.session.accessToken,
    });
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.data[0].work.id, f.workId);
    assert.equal(listRes.body.meta.stats.total, 2);
    assert.equal(listRes.body.meta.stats.byStatus.reading, 1);
    assert.equal(listRes.body.meta.stats.byStatus.completed, 1);
    assert.equal(listRes.body.meta.stats.averageRating, 9);

    // Export
    const exp = await f.h.request({
      method: "GET",
      path: "/api/v1/me/bookmark-export?page=1&limit=10",
      token: f.session.accessToken,
    });
    assert.equal(exp.status, 200);
    assert.equal(exp.body.data.formatVersion, 1);
    assert.equal(exp.body.data.entries.length, 2);

    // Import into other user with skip & replace
    const imp1 = await other.h.request({
      method: "POST",
      path: "/api/v1/me/bookmark-imports",
      token: other.session.accessToken,
      body: {
        formatVersion: 1,
        conflictPolicy: "skip",
        entries: exp.body.data.entries,
      },
    });
    assert.equal(imp1.status, 200);
    assert.equal(imp1.body.data.imported, 2);
    assert.equal(imp1.body.data.skipped, 0);

    const impSkip = await other.h.request({
      method: "POST",
      path: "/api/v1/me/bookmark-imports",
      token: other.session.accessToken,
      body: {
        formatVersion: 1,
        conflictPolicy: "skip",
        entries: exp.body.data.entries,
      },
    });
    assert.equal(impSkip.body.data.imported, 0);
    assert.equal(impSkip.body.data.skipped, 2);

    // History delete & restore (ReadingModule PUT /me/history/:workId + LibraryModule DELETE/POST)
    const ch1 = await f.h.db.chapter.findFirstOrThrow({
      where: { workId: f.workId },
    });
    const saveHist = await f.h.request({
      method: "PUT",
      path: `/api/v1/me/history/${f.workId}`,
      token: f.session.accessToken,
      body: { chapterId: ch1.id, percent: 45, eventId: randomUUID() },
    });
    assert.equal(saveHist.status, 200, JSON.stringify(saveHist.body));

    // Other user cannot restore f's history or delete it
    assert.equal(
      (
        await other.h.request({
          method: "DELETE",
          path: `/api/v1/me/history/${f.workId}/chapters/${ch1.id}`,
          token: other.session.accessToken,
        })
      ).status,
      404,
    );

    const delChapter = await f.h.request({
      method: "DELETE",
      path: `/api/v1/me/history/${f.workId}/chapters/${ch1.id}`,
      token: f.session.accessToken,
    });
    assert.equal(delChapter.status, 200);
    assert.equal(delChapter.body.data, null);

    // Reject both workIds and chapterIds together
    assert.equal(
      (
        await f.h.request({
          method: "POST",
          path: "/api/v1/me/history-restorations",
          token: f.session.accessToken,
          body: { workIds: [f.workId], chapterIds: [ch1.id] },
        })
      ).status,
      400,
    );

    const restored = await f.h.request({
      method: "POST",
      path: "/api/v1/me/history-restorations",
      token: f.session.accessToken,
      body: { workIds: [f.workId] },
    });
    assert.equal(restored.status, 200);
    assert.equal(restored.body.data.restoredCount, 1);

    // Clear all & restore by chapterIds
    const cleared = await f.h.request({
      method: "DELETE",
      path: "/api/v1/me/history",
      token: f.session.accessToken,
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.data.deletedCount, 1);

    const restored2 = await f.h.request({
      method: "POST",
      path: "/api/v1/me/history-restorations",
      token: f.session.accessToken,
      body: { chapterIds: [ch1.id] },
    });
    assert.equal(restored2.status, 200);
    assert.equal(restored2.body.data.restoredCount, 1);
  } finally {
    await other.h.close();
    await f2.h.close();
    await f.h.close();
  }
});
