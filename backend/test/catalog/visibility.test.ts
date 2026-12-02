import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createChapterFixture } from "../helpers/chapter-fixture";
for (const medium of ["novel", "comic"] as const)
  test(
    medium +
      " visibility guards work chapter and media without publishing drafts",
    async () => {
      const f = await createPublishedFixture(medium);
      try {
        const path = `/works/${f.workId}/visibility`,
          w = await f.work();
        assert.equal(
          (
            await f.command("PATCH", path, {
              visibility: "public",
              expectedVersion: w.version,
            })
          ).status,
          200,
        );
        assert.equal((await f.work()).version, w.version);
        const hide = await f.command("PATCH", path, {
          visibility: "hidden",
          expectedVersion: w.version,
        });
        assert.equal(hide.status, 200, JSON.stringify(hide.body));
        assert.equal(
          (
            await f.h.request({
              method: "GET",
              path: `/api/v1/works/${f.workId}`,
            })
          ).status,
          404,
        );
        assert.equal(
          (
            await f.h.request({
              method: "GET",
              path: `/api/v1/works/${f.workId}/chapters/${f.chapter.id}`,
            })
          ).status,
          404,
        );
        const asset =
          medium === "novel" ? f.cover.id : f.content.pages[0].assetId;
        assert.equal(
          (
            await f.h.request({
              method: "GET",
              path: `/api/v1/media/${asset}/access`,
            })
          ).status,
          404,
        );
        assert.equal(
          (
            await f.command("PATCH", path, {
              visibility: "public",
              expectedVersion: w.version,
            })
          ).status,
          409,
        );
        const show = await f.command("PATCH", path, {
          visibility: "public",
          expectedVersion: (await f.work()).version,
        });
        assert.equal(show.status, 200);
        assert.equal(show.body.data.title, w.title);
        assert.equal(show.body.data.status, w.status);
        assert.equal(
          (
            await f.h.request({
              method: "GET",
              path: `/api/v1/works/${f.workId}/chapters/${f.chapter.id}`,
            })
          ).status,
          200,
        );
      } finally {
        await f.h.close();
      }
    },
  );
test("Draft cannot Show and visibility cannot change to private", async () => {
  const f = await createChapterFixture();
  try {
    const path = `/works/${f.workId}/visibility`;
    assert.equal(
      (
        await f.command("PATCH", path, {
          visibility: "public",
          expectedVersion: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await f.command("PATCH", path, {
          visibility: "private",
          expectedVersion: 1,
        })
      ).status,
      400,
    );
  } finally {
    await f.h.close();
  }
});
