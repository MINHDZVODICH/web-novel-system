import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { MediaResultConsumer } from "../../src/features/media/media-result-consumer";
import { createObjectHandler } from "../../lambdas/image-verifier/handler";
const image = (format: "png" | "webp" = "png") =>
  sharp({
    create: { width: 320, height: 240, channels: 3, background: "#abc" },
  })
    [format]()
    .toBuffer();
async function page(
  f: Awaited<ReturnType<typeof createChapterFixture>>,
  bytes: Buffer,
  contentType = "image/png",
) {
  const r = await f.command("POST", "/media/uploads", {
    purpose: "chapter_page",
    workId: f.workId,
    policyVersion: 1,
    fileName: "1.png",
    contentType,
    sizeBytes: bytes.length,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const a = await f.h.db.mediaAsset.findUniqueOrThrow({
    where: { id: r.body.data.assetId },
  });
  f.storage.objects.set(a.sourceKey + "@v1", bytes);
  await createObjectHandler(f.storage, (r) =>
    f.h.resolve<MediaResultConsumer>(MediaResultConsumer).applyMediaResult(r),
  )({ Records: [{ s3: { object: { key: a.sourceKey, versionId: "v1" } } }] });
  return f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } });
}
test("draft page is owner-only; published page public; work lock denies even owner", async () => {
  const f = await createChapterFixture("comic"),
    other = await createChapterFixture();
  try {
    const a = await page(f, await image());
    const path = `/media/${a.id}/access`;
    assert.equal((await other.command("GET", path)).status, 404);
    let r = await f.command("GET", path);
    assert.equal(r.status, 200);
    assert.equal(
      new Date(r.body.data.expiresAt).getTime(),
      f.clock.now().getTime() + 300000,
    );
    assert.equal(r.headers["cache-control"], "no-store");
    const c = await f.createChapter({
      ...f.chapterInput,
      content: {
        kind: "pages",
        pages: [
          { clientPageId: randomUUID(), assetId: a.id, fileName: "1.png" },
        ],
      },
    });
    assert.equal(c.status, 201);
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1" + path })).status,
      404,
    );
    await f.h.db.$transaction(async (tx) => {
      await tx.chapter.update({
        where: { id: c.body.data.id },
        data: { publishedRevisionId: c.body.data.draftRevisionId },
      });
      await tx.work.update({
        where: { id: f.workId },
        data: {
          status: "releasing",
          visibility: "public",
          publishedChapterCount: 1,
        },
      });
    });
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1" + path })).status,
      200,
    );
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    assert.equal((await f.command("GET", path)).status, 200);
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: true },
    });
    assert.equal((await f.command("GET", path)).status, 404);
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1" + path })).status,
      404,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("page grant and attachment enforce work ownership", async () => {
  const f = await createChapterFixture("comic"),
    other = await createChapterFixture("comic");
  try {
    const a = await page(f, await image());
    assert.equal(
      (
        await other.command("POST", "/media/uploads", {
          purpose: "chapter_page",
          workId: f.workId,
          policyVersion: 1,
          fileName: "1.png",
          contentType: "image/png",
          sizeBytes: 100,
        })
      ).status,
      404,
    );
    const c = await other.createChapter({
      ...other.chapterInput,
      content: {
        kind: "pages",
        pages: [
          { clientPageId: randomUUID(), assetId: a.id, fileName: "1.png" },
        ],
      },
    });
    assert.equal(c.status, 404);
    assert.equal(
      await other.h.db.chapter.count({ where: { workId: other.workId } }),
      0,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
