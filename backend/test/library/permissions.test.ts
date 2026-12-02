import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryFixture } from "./helpers";
import { createChapterFixture } from "../helpers/chapter-fixture";
test("library_public_access checks actual publication and allows private cleanup only", async () => {
  const f = await libraryFixture(),
    draft = await createChapterFixture();
  try {
    const path = `/api/v1/me/work-interactions/${f.workId}`;
    assert.equal((await f.h.request({ method: "GET", path })).status, 401);
    assert.equal(
      (
        await f.call(
          "bookmark",
          { expectedVersion: 0 },
          draft.session.accessToken,
        )
      ).status,
      200,
    );
    await draft.h.db.work.update({
      where: { id: draft.workId },
      data: {
        status: "releasing",
        visibility: "public",
        publishedChapterCount: 1,
        chapterCount: 1,
      },
    });
    assert.equal(
      (
        await f.call(
          "bookmark",
          { expectedVersion: 0 },
          f.session.accessToken,
          draft.workId,
        )
      ).status,
      404,
    );
    await f.call("bookmark", { expectedVersion: 0 });
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { visibility: "hidden" },
    });
    assert.equal((await f.call("read")).status, 404);
    assert.equal(
      (await f.call("rate", { expectedVersion: 1, rating: 8 })).status,
      404,
    );
    const r = await f.call("unbookmark", { expectedVersion: 1 });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.bookmarked, false);
    assert.equal("title" in r.body.data, false);
    await f.h.db.refreshFamily.update({
      where: { id: f.session.sessionId },
      data: { revokedAt: f.clock.now() },
    });
    assert.equal((await f.call("read")).status, 401);
  } finally {
    await f.h.close();
    await draft.h.close();
  }
});
