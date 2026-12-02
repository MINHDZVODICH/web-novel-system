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
import { MediaCleanupService } from "../../src/features/media/media-cleanup.service";
test("prepared import reference protects page until expired import is pruned", async () => {
  const f = await createChapterFixture("comic");
  try {
    const a = await page(f, await image());
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(f.clock.now().getTime() - 86400001) },
    });
    const job = await f.h.db.chapterImport.create({
      data: {
        ownerId: f.session.user.id,
        workId: f.workId,
        kind: "comic_zip",
        policyVersion: 1,
        sourceKey: "archives/" + randomUUID(),
        expiresAt: new Date(f.clock.now().getTime() + 86400000),
      },
    });
    await f.h.db.importAssetReference.create({
      data: { importId: job.id, assetId: a.id },
    });
    const gc = f.h.resolve<MediaCleanupService>(MediaCleanupService);
    await gc.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
    f.clock.advance(86400001);
    await gc.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "deleted",
    );
  } finally {
    await f.h.close();
  }
});

test("expired imports beyond first 100 are not starved", async () => {
  const f = await createChapterFixture("comic");
  try {
    const a = await page(f, await image());
    const now = f.clock.now().getTime();
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(now - 2 * 86400000) },
    });
    await f.h.db.chapterImport.createMany({
      data: Array.from({ length: 105 }, () => ({
        ownerId: f.session.user.id,
        workId: f.workId,
        kind: "comic_zip",
        policyVersion: 1,
        sourceKey: "archives/" + randomUUID(),
        expiresAt: new Date(now - 86400000),
      })),
    });
    const job = await f.h.db.chapterImport.create({
      data: {
        ownerId: f.session.user.id,
        workId: f.workId,
        kind: "comic_zip",
        policyVersion: 1,
        sourceKey: "archives/" + randomUUID(),
        expiresAt: new Date(now - 1000),
      },
    });
    await f.h.db.importAssetReference.create({
      data: { importId: job.id, assetId: a.id },
    });
    await f.h.resolve<MediaCleanupService>(MediaCleanupService).sweep(100);
    assert.equal(
      await f.h.db.importAssetReference.count({ where: { importId: job.id } }),
      0,
    );
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "deleted",
    );
  } finally {
    await f.h.close();
  }
});
