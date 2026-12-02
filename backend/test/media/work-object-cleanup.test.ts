import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { MediaResultConsumer } from "../../src/features/media/media-result-consumer";
import { createObjectHandler } from "../../lambdas/image-verifier/handler";
test("late verified pages cannot resurrect deleted story and cleanup retries storage errors", async () => {
  const f = await createChapterFixture("comic");
  try {
    const png = await sharp({
      create: { width: 20, height: 30, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    const grant = await f.command("POST", "/media/uploads", {
      purpose: "chapter_page",
      workId: f.workId,
      policyVersion: 1,
      fileName: "1.png",
      contentType: "image/png",
      sizeBytes: png.length,
    });
    assert.equal(grant.status, 201);
    const a = await f.h.db.mediaAsset.findUniqueOrThrow({
        where: { id: grant.body.data.assetId },
      }),
      w = await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } });
    assert.equal(
      (
        await f.command("DELETE", `/works/${w.id}`, {
          confirmationTitle: w.title,
          expectedVersion: w.version,
        })
      ).status,
      200,
    );
    assert.equal(
      await f.h.db.mediaAsset.findUnique({ where: { id: a.id } }),
      null,
    );
    f.storage.objects.set(a.sourceKey + "@late", png);
    const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);
    let delivered: any;
    const handler = createObjectHandler(f.storage, async (r) => {
      delivered = r;
      await consumer.applyMediaResult(r);
    });
    await handler({
      Records: [{ s3: { object: { key: a.sourceKey, versionId: "late" } } }],
    });
    await consumer.applyMediaResult(delivered);
    assert.equal(
      await f.h.db.mediaAsset.findUnique({ where: { id: a.id } }),
      null,
    );
    const worker = f.h.resolve<any>("WORK_OBJECT_CLEANUP");
    f.storage.failDelete = true;
    await worker.runOnce({ limit: 100 });
    assert.ok(
      await f.h.db.workObjectCleanupJob.count({ where: { state: "retry" } }),
    );
    f.storage.failDelete = false;
    f.clock.advance(301000);
    await worker.runOnce({ limit: 100 });
    await worker.runOnce({ limit: 100 });
    assert.ok(f.storage.deleted.includes(a.sourceKey));
    assert.equal(f.storage.objects.has(a.sourceKey + "@late"), false);
    assert.equal(await f.h.db.work.findUnique({ where: { id: w.id } }), null);
    await assert.rejects(() =>
      consumer.applyMediaResult({
        eventId: randomUUID(),
        assetId: a.id,
        sourceKey: "staging/foreign/key",
        sourceVersionId: "bad",
        outcome: "rejected",
        errorCode: "BAD",
      }),
    );
  } finally {
    await f.h.close();
  }
});

for (const medium of ["novel", "comic"] as const) {
  test(`${medium} archive completing after empty retirement scan is eventually deleted`, async () => {
    const archive = new FakeArchiveStorage();
    const f = await createChapterFixture(medium, {
      overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
    });
    try {
      const r = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
        kind: medium === "comic" ? "comic_zip" : "novel_zip",
        policyVersion: 1,
        fileName: "chapters.zip",
        sizeBytes: 100,
        expectedWorkVersion: 1,
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const key = r.body.data.upload.fields.key;
      const w = await f.h.db.work.findUniqueOrThrow({
        where: { id: f.workId },
      });
      assert.equal(
        (
          await f.command("DELETE", `/works/${w.id}`, {
            confirmationTitle: w.title,
            expectedVersion: w.version,
          })
        ).status,
        200,
      );
      const worker = f.h.resolve<any>("WORK_OBJECT_CLEANUP");
      const runOwnJobs = async () => {
        await f.h.db.workObjectCleanupJob.updateMany({
          where: {
            key,
            state: { in: ["queued", "retry"] },
            nextAttemptAt: { lte: f.clock.now() },
          },
          data: { nextAttemptAt: new Date(0) },
        });
        return worker.runOnce({ limit: 100 });
      };
      f.clock.advance(301000);
      await runOwnJobs();
      assert.equal(archive.objects.size, 0);
      archive.put(key, new Uint8Array([1, 2, 3]), "late", f.clock.now());
      f.clock.advance(3601000);
      await runOwnJobs();
      await runOwnJobs();
      assert.equal(archive.objects.has(key + "@late"), false);
      assert.equal(await f.h.db.work.findUnique({ where: { id: w.id } }), null);
    } finally {
      await f.h.close();
    }
  });
}

test("expired cleanup lease is reclaimed and the old fence cannot complete", async () => {
  const f = await createChapterFixture();
  let release!: () => void;
  try {
    const key = `staging/${f.session.user.id}/cleanup-fence`;
    const job = await f.h.db.workObjectCleanupJob.create({
      data: {
        identity: randomUUID(),
        kind: "media",
        key,
        versionId: "v1",
        scan: false,
        nextAttemptAt: new Date(0),
        createdAt: f.clock.now(),
      },
    });
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = f.storage.deleteVersion.bind(f.storage);
    let first = true;
    f.storage.deleteVersion = async (...args) => {
      if (first) {
        first = false;
        entered();
        await blocked;
      }
      return original(...args);
    };
    const worker = f.h.resolve<any>("WORK_OBJECT_CLEANUP");
    const old = worker.runOnce({ limit: 1 });
    await started;
    f.clock.advance(120001);
    const fresh = await worker.runOnce({ limit: 1 });
    assert.equal(fresh.done, 1);
    release();
    assert.equal((await old).done, 0);
    const final = await f.h.db.workObjectCleanupJob.findUniqueOrThrow({
      where: { id: job.id },
    });
    assert.equal(final.state, "done");
    assert.equal(final.fence, 2);
    assert.equal(final.holder, null);
  } finally {
    release?.();
    await f.h.close();
  }
});
