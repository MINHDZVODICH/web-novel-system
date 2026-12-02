import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { zipSync } from "fflate";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { ChapterPublicationWorker } from "../../src/features/chapters/publication-worker";
import { ChapterScheduleRepository } from "../../src/features/chapters/chapter-schedule.repository";
import { ChapterImportWorker } from "../../src/features/chapters/imports/chapter-import-worker";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
test("claimed publication cannot publish after hard delete", async () => {
  const f = await createPublishedFixture();
  try {
    const r = await f.createChapter({
      ...f.chapterInput,
      title: "Scheduled chapter",
      expectedWorkVersion: (await f.work()).version,
      content: f.content,
      publication: {
        kind: "later",
        acceptedGuidelines: true,
        publishAt: new Date(f.clock.now().getTime() + 1000).toISOString(),
      },
    });
    assert.equal(r.status, 201);
    f.clock.advance(1100);
    const scheduled = await f.h.db.chapterSchedule.findFirstOrThrow({
      where: { chapterId: r.body.data.id },
    });
    const claim = await f.h.db.chapterSchedule.update({
      where: { id: scheduled.id },
      data: {
        holder: randomUUID(),
        fence: { increment: 1 },
        leaseUntil: new Date(f.clock.now().getTime() + 60000),
      },
    });
    const w = await f.work();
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
      await f.h
        .resolve<ChapterPublicationWorker>(ChapterPublicationWorker)
        .process(claim),
      "stale",
    );
    assert.equal(await f.h.db.work.findUnique({ where: { id: w.id } }), null);
  } finally {
    await f.h.close();
  }
});
test("deleting during Comic ZIP preparation cleans objects written after retirement", async () => {
  const archive = new FakeArchiveStorage(),
    f = await createChapterFixture("comic", {
      overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
    });
  try {
    const png = await sharp({
        create: { width: 20, height: 30, channels: 3, background: "red" },
      })
        .png()
        .toBuffer(),
      zip = zipSync({ "1.png": png });
    const r = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
      kind: "comic_zip",
      policyVersion: 1,
      fileName: "pages.zip",
      sizeBytes: zip.length,
      expectedWorkVersion: 1,
    });
    assert.equal(r.status, 201);
    archive.put(r.body.data.upload.fields.key, zip);
    assert.equal(
      (
        await f.command(
          "POST",
          `/chapter-imports/${r.body.data.importId}/completion`,
        )
      ).status,
      200,
    );
    await f.h.db.chapterImport.update({
      where: { id: r.body.data.importId },
      data: { createdAt: new Date(0) },
    });
    const original = f.storage.writeStaging.bind(f.storage);
    let deleted = false;
    f.storage.writeStaging = async (key, bytes) => {
      if (!deleted) {
        deleted = true;
        const w = await f.h.db.work.findUniqueOrThrow({
          where: { id: f.workId },
        });
        const d = await f.command("DELETE", `/works/${w.id}`, {
          confirmationTitle: w.title,
          expectedVersion: w.version,
        });
        assert.equal(d.status, 200, JSON.stringify(d.body));
      }
      return original(key, bytes);
    };
    await f.h
      .resolve<ChapterImportWorker>(ChapterImportWorker)
      .runOnce({ limit: 1 });
    assert.equal(deleted, true);
    assert.equal(
      await f.h.db.work.findUnique({ where: { id: f.workId } }),
      null,
    );
    assert.equal(
      await f.h.db.mediaAsset.count({ where: { workId: f.workId } }),
      0,
    );
    f.clock.advance(301000);
    const worker = f.h.resolve<any>("WORK_OBJECT_CLEANUP");
    // Prioritize this fixture over unrelated retained cleanup jobs in the shared test DB.
    await f.h.db.workObjectCleanupJob.updateMany({
      where: {
        key: r.body.data.upload.fields.key,
        state: { in: ["queued", "retry"] },
      },
      data: { nextAttemptAt: new Date(0) },
    });
    await worker.runOnce({ limit: 100 });
    assert.ok(f.storage.deleted.some((k) => k.startsWith("verified/")));
    assert.ok(archive.deleted.length);
  } finally {
    await f.h.close();
  }
});
