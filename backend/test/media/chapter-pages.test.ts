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
test("small chapter pages accept PNG and static WebP while cover rules remain separate", async () => {
  const f = await createChapterFixture("comic");
  try {
    for (const format of ["png", "webp"] as const) {
      const a = await page(f, await image(format), "image/" + format);
      assert.equal(a.state, "ready");
      assert.equal(a.width, 320);
      assert.equal(a.height, 240);
      assert.equal(a.mime, "image/" + format);
    }
    const policy = await f.command("GET", "/media/policies/chapter-pages");
    assert.equal(policy.status, 200);
    assert.equal(policy.body.data.maxPages, 150);
  } finally {
    await f.h.close();
  }
});
test("page verification rejects animated, forged and oversized pixel content", async () => {
  const f = await createChapterFixture("comic");
  try {
    const animated = await sharp(
      Buffer.concat([
        Buffer.alloc(16 * 16 * 3, 0),
        Buffer.alloc(16 * 16 * 3, 255),
      ]),
      { raw: { width: 16, height: 32, channels: 3, pageHeight: 16 } },
    )
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();
    assert.equal((await sharp(animated).metadata()).pages, 2);
    const fake = Buffer.from("not an image");
    const huge = await sharp({
      create: { width: 8001, height: 5000, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    for (const bytes of [animated, fake, huge]) {
      const a = await page(f, bytes);
      assert.equal(a.state, "rejected");
    }
  } finally {
    await f.h.close();
  }
});
test("frozen upload policy survives current policy changes and stale verification", async () => {
  const f = await createChapterFixture("comic");
  try {
    const bytes = await image(),
      r = await f.command("POST", "/media/uploads", {
        purpose: "chapter_page",
        workId: f.workId,
        policyVersion: 1,
        fileName: "1.png",
        contentType: "image/png",
        sizeBytes: bytes.length,
      });
    assert.equal(r.status, 201);
    const a = await f.h.db.mediaAsset.findUniqueOrThrow({
      where: { id: r.body.data.assetId },
    });
    const old = await f.h.db.chapterMediaPolicy.findUniqueOrThrow({
      where: { version: 1 },
    });
    await f.h.db.chapterMediaPolicy.upsert({
      where: { version: 2 },
      create: {
        version: 2,
        rules: { ...(old.rules as any), maxImageBytes: 1 },
      },
      update: {},
    });
    await f.h.db.chapterMediaPolicyCurrent.update({
      where: { name: "chapter_pages" },
      data: { version: 2 },
    });
    try {
      f.storage.objects.set(a.sourceKey + "@v1", bytes);
      const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);
      const handler = createObjectHandler(f.storage, (r) =>
        consumer.applyMediaResult(r),
      );
      await handler({
        Records: [{ s3: { object: { key: a.sourceKey, versionId: "v1" } } }],
      });
      assert.equal(
        (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
          .state,
        "ready",
      );
      f.storage.objects.set(a.sourceKey + "@v2", bytes);
      await handler({
        Records: [{ s3: { object: { key: a.sourceKey, versionId: "v2" } } }],
      });
      assert.equal(
        (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
          .sourceVersionId,
        "v1",
      );
      assert.equal(
        await f.h.db.mediaDiscardedVersion.count({ where: { assetId: a.id } }),
        1,
      );
    } finally {
      await f.h.db.chapterMediaPolicyCurrent.update({
        where: { name: "chapter_pages" },
        data: { version: 1 },
      });
    }
  } finally {
    await f.h.close();
  }
});

test("re-encoded page output is bounded even when compressed input fits", async () => {
  const { verifyPage } = await import("../../src/core/media/verify-image");
  const bytes = await sharp({
    create: { width: 100, height: 100, channels: 3, background: "red" },
  })
    .png({ palette: true })
    .toBuffer();
  await assert.rejects(
    verifyPage(bytes, {
      maxImageBytes: 200,
      maxPixels: 40000000,
      mimeTypes: ["image/png"],
    }),
  );
});
test("import page preparation retries reuse one asset and never create chapter", async () => {
  const f = await createChapterFixture("comic");
  try {
    const { ImportedPagePreparer } =
        await import("../../src/features/media/imported-page-preparer"),
      { MediaPolicyReader } =
        await import("../../src/features/media/media-policy.service");
    const job = await f.h.db.chapterImport.create({
      data: {
        ownerId: f.session.user.id,
        workId: f.workId,
        kind: "comic_zip",
        policyVersion: 1,
        sourceKey: "archives/" + randomUUID(),
        state: "processing",
        expiresAt: new Date(f.clock.now().getTime() + 86400000),
      },
    });
    const policy = await f.h
        .resolve<InstanceType<typeof MediaPolicyReader>>(MediaPolicyReader)
        .current(),
      input = {
        ownerId: f.session.user.id,
        workId: f.workId,
        importId: job.id,
        index: 1,
        bytes: await image(),
        policy,
      },
      preparer =
        f.h.resolve<InstanceType<typeof ImportedPagePreparer>>(
          ImportedPagePreparer,
        );
    const a = await preparer.prepareImportedPage(input),
      b = await preparer.prepareImportedPage(input);
    assert.equal(a.assetId, b.assetId);
    assert.equal(
      await f.h.db.importAssetReference.count({ where: { importId: job.id } }),
      1,
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
