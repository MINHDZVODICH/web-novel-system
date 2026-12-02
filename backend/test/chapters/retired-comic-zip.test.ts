import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { ChapterImportWorker } from "../../src/features/chapters/imports/chapter-import-worker";
import {
  IMPORTED_PAGE_PREPARATION,
  type ImportedPagePreparation,
} from "../../src/shared/contracts/chapters";

async function createImportFixture() {
  const archive = new FakeArchiveStorage();
  const f = await createChapterFixture("novel", {
    overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
  });
  const worker = f.h.resolve<ChapterImportWorker>(ChapterImportWorker);
  const pages = f.h.resolve<ImportedPagePreparation>(IMPORTED_PAGE_PREPARATION);
  return {
    ...f,
    archive,
    worker,
    pages,
  };
}

test("Rejection of direct comic ZIP and idle rejection of legacy queued comic job", async (t) => {
  const f = await createImportFixture();
  let legacyJobId: string | undefined;
  let novelJobId: string | undefined;
  try {
    // 1. Direct comic ZIP request is rejected with 400
    const comicReq = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
      kind: "comic_zip",
      expectedWorkVersion: 1,
      fileName: "comic.zip",
      sizeBytes: 1000,
      policyVersion: 1,
    });
    assert.equal(
      comicReq.status,
      400,
      `Expected 400 for direct comic_zip, got ${comicReq.status}`,
    );

    // 2. Legacy queued comic job is rejected without storage stream or image preparation
    legacyJobId = randomUUID();
    const now = f.clock.now();
    await f.h.db.chapterImport.create({
      data: {
        id: legacyJobId,
        ownerId: f.session.user.id,
        workId: f.workId,
        kind: "comic_zip",
        state: "processing",
        sourceKey: `archives/${f.session.user.id}/${legacyJobId}/source.zip`,
        sourceVersionId: "v1",
        policyVersion: 1,
        declaredSize: 1000,
        fileName: "legacy.zip",
        expiresAt: new Date(now.getTime() + 86400000),
        createdAt: new Date(-Date.now()),
        startedAt: now,
      },
    });

    const streamSpy = t.mock.method(f.archive, "openVersionStream");
    const pagesSpy = t.mock.method(f.pages, "prepareImportedPage");

    const legacyRun = await f.worker.runOnce({ limit: 1 });
    assert.equal(legacyRun.claimed, 1);
    assert.equal(legacyRun.rejected, 1);
    assert.equal(legacyRun.ready, 0);

    assert.equal(
      streamSpy.mock.callCount(),
      0,
      "openVersionStream must not be called for retired comic job",
    );
    assert.equal(
      pagesSpy.mock.callCount(),
      0,
      "prepareImportedPage must not be called for retired comic job",
    );

    const legacyJob = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: legacyJobId },
    });
    assert.equal(legacyJob.state, "rejected");
    assert.equal(legacyJob.holder, null);
    assert.equal(legacyJob.leaseUntil, null);
    assert.deepEqual(legacyJob.errors, [
      {
        path: "[archive]",
        reason:
          "Comic ZIP import is retired. Only novel ZIP imports are supported.",
      },
    ]);

    // 3. Positive novel ZIP request and worker processing still succeed
    const chapterBody = "This is a legitimate novel chapter body with enough text content to pass all reader verifications. ".repeat(6);
    const novelBytes = zipSync({
      "1 - Chapter One.txt": strToU8(chapterBody),
    });
    const novelReq = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
      kind: "novel_zip",
      expectedWorkVersion: 1,
      fileName: "novel.zip",
      sizeBytes: novelBytes.length,
      policyVersion: 1,
    });
    assert.equal(
      novelReq.status,
      201,
      `Expected 201 for novel_zip request, got ${novelReq.status}: ${JSON.stringify(novelReq.body)}`,
    );
    novelJobId = novelReq.body.data.importId;
    const sourceKey = novelReq.body.data.upload.fields.key;

    // Prioritize job over any older jobs
    await f.h.db.chapterImport.update({
      where: { id: novelJobId },
      data: { createdAt: new Date(-Date.now() - 100000) },
    });

    f.archive.put(sourceKey, novelBytes);

    const completeRes = await f.command(
      "POST",
      `/chapter-imports/${novelJobId}/completion`,
    );
    assert.equal(
      completeRes.status,
      200,
      `Expected 200 for completion, got ${completeRes.status}: ${JSON.stringify(completeRes.body)}`,
    );

    const jobBefore = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: novelJobId },
    });
    assert.equal(
      jobBefore.state,
      "processing",
      `Job before runOnce must be 'processing', got ${jobBefore.state}`,
    );
    assert.ok(
      jobBefore.sourceVersionId,
      `Job before runOnce must have sourceVersionId, got ${jobBefore.sourceVersionId}`,
    );

    const novelRun = await f.worker.runOnce({ limit: 1 });
    assert.equal(
      novelRun.claimed,
      1,
      `novelRun.claimed expected 1 got ${novelRun.claimed}. jobBefore: ${JSON.stringify(jobBefore)}, novelRun: ${JSON.stringify(novelRun)}`,
    );
    assert.equal(
      novelRun.ready,
      1,
      `novelRun.ready expected 1 got ${novelRun.ready}. novelRun: ${JSON.stringify(novelRun)}`,
    );
    assert.equal(
      novelRun.rejected,
      0,
      `novelRun.rejected expected 0 got ${novelRun.rejected}. novelRun: ${JSON.stringify(novelRun)}`,
    );

    const finishedJob = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: novelJobId },
    });
    assert.equal(
      finishedJob.state,
      "ready",
      `Finished job must be ready, got ${finishedJob.state}: ${JSON.stringify(finishedJob.errors)}`,
    );
    const manifest = finishedJob.manifest as any;
    assert.equal(manifest.kind, "chapters");
    assert.equal(manifest.chapters.length, 1);
    assert.equal(manifest.chapters[0].title, "Chapter One");
  } finally {
    try {
      const ids = [legacyJobId, novelJobId].filter(Boolean) as string[];
      if (ids.length) {
        await f.h.db.chapterImport.deleteMany({
          where: { id: { in: ids } },
        });
      }
    } catch {
      // Ignore cleanup error if DB connection closed
    }
    await f.h.close();
  }
});
