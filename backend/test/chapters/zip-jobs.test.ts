import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { ChapterImportWorker } from "../../src/features/chapters/imports/chapter-import-worker";
async function fixture(medium: "novel" | "comic" = "comic") {
  const archive = new FakeArchiveStorage(),
    f = await createChapterFixture(medium, {
      overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
    });
  return {
    ...f,
    archive,
    worker: f.h.resolve<ChapterImportWorker>(ChapterImportWorker),
  };
}
async function comicZip() {
  const png = await sharp({
    create: { width: 20, height: 30, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  return zipSync({ "2.png": png, "1.png": png });
}
async function request(
  f: Awaited<ReturnType<typeof fixture>>,
  bytes: Uint8Array,
  key = randomUUID(),
) {
  const r = await f.command(
    "POST",
    `/works/${f.workId}/chapter-imports`,
    {
      kind: f.chapterInput.content.kind === "text" ? "novel_zip" : "comic_zip",
      expectedWorkVersion: 1,
      fileName: "chapters.zip",
      sizeBytes: bytes.length,
      policyVersion: 1,
    },
    key,
  );
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // Prioritize this fixture over durable jobs left by earlier test runs.
  await f.h.db.chapterImport.update({
    where: { id: r.body.data.importId },
    data: { createdAt: new Date(-Date.now()) },
  });
  return r.body.data;
}
test("ZIP prepare is idempotent and does not save chapter before explicit commit", async () => {
  const f = await fixture();
  try {
    const bytes = await comicZip(),
      key = randomUUID(),
      r = await request(f, bytes, key),
      retry = await request(f, bytes, key);
    assert.equal(r.importId, retry.importId);
    assert.equal(
      (await f.command("POST", `/chapter-imports/${r.importId}/completion`))
        .status,
      409,
    );
    const source = r.upload.fields.key;
    f.archive.put(source, bytes, "v1", new Date(1));
    assert.equal(
      (await f.command("POST", `/chapter-imports/${r.importId}/completion`))
        .status,
      200,
    );
    f.archive.put(
      source,
      zipSync({ "bad.txt": strToU8("bad") }),
      "v2",
      new Date(2),
    );
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    const results = await Promise.all([
      f.worker.runOnce({ limit: 1 }),
      f.worker.runOnce({ limit: 1 }),
    ]);
    const status = await f.command("GET", `/chapter-imports/${r.importId}`);
    assert.equal(status.body.data.state, "ready", JSON.stringify(status.body));
    assert.equal(status.body.data.manifest.pages.length, 2);
    assert.equal(
      (
        await f.h.db.chapterImport.findUniqueOrThrow({
          where: { id: r.importId },
        })
      ).sourceVersionId,
      "v1",
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("invalid image rejects entire ZIP and reports the offending path", async () => {
  const f = await fixture();
  try {
    const good = await comicZip(),
      png = (await import("fflate")).unzipSync(good)["1.png"],
      bytes = zipSync({ "1.png": png, "2.png": strToU8("broken image") });
    const r = await request(f, bytes);
    f.archive.put(r.upload.fields.key, bytes);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    await f.worker.runOnce({ limit: 1 });
    const status = await f.command("GET", `/chapter-imports/${r.importId}`);
    assert.equal(status.body.data.state, "rejected");
    assert.equal(status.body.data.errors[0].path, "2.png");
    assert.equal(status.body.data.manifest, null);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("Novel ZIP prepares a contiguous block without a 200 chapter-number cap", async () => {
  const f = await fixture("novel");
  try {
    const bytes = zipSync({
        "201-First.txt": strToU8("First draft"),
        "202-Second.md": strToU8("Second draft"),
      }),
      r = await request(f, bytes);
    f.archive.put(r.upload.fields.key, bytes);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    await f.worker.runOnce({ limit: 1 });
    const j = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: r.importId },
    });
    assert.equal(j.state, "ready", JSON.stringify(j.errors));
    assert.deepEqual(
      (j.manifest as any).chapters.map((x: any) => x.number),
      [201, 202],
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("ZIP import ownership and same-key payload conflicts are enforced", async () => {
  const f = await fixture(),
    other = await fixture();
  try {
    const data = await comicZip(),
      key = randomUUID(),
      r = await request(f, data, key);
    assert.equal(
      (await other.command("GET", `/chapter-imports/${r.importId}`)).status,
      404,
    );
    const changed = await f.command(
      "POST",
      `/works/${f.workId}/chapter-imports`,
      {
        kind: "comic_zip",
        expectedWorkVersion: 1,
        fileName: "other.zip",
        sizeBytes: data.length,
        policyVersion: 1,
      },
      key,
    );
    assert.equal(changed.status, 409);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("ZIP names diagnostics are bounded and preserve total error count", async () => {
  const f = await fixture();
  try {
    const files = Object.fromEntries(
        Array.from({ length: 30 }, (_, i) => [
          `bad-${i}.txt`,
          strToU8("not an image"),
        ]),
      ),
      data = zipSync(files),
      r = await request(f, data);
    f.archive.put(r.upload.fields.key, data);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    await f.worker.runOnce({ limit: 1 });
    const status = await f.command("GET", `/chapter-imports/${r.importId}`);
    assert.equal(status.body.data.state, "rejected");
    assert.equal(status.body.data.errors.length, 20);
    assert.ok(status.body.data.totalErrors >= 30);
  } finally {
    await f.h.close();
  }
});
test("expired import processing lease is reclaimed and old fence cannot complete", async () => {
  const f = await fixture();
  try {
    const data = await comicZip(),
      r = await request(f, data);
    f.archive.put(r.upload.fields.key, data);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    await f.h.db.chapterImport.update({
      where: { id: r.importId },
      data: {
        holder: "crashed",
        fence: 4,
        startedAt: f.clock.now(),
        leaseUntil: new Date(f.clock.now().getTime() - 1),
      },
    });
    await f.worker.runOnce({ limit: 1 });
    const j = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: r.importId },
    });
    assert.equal(j.state, "ready");
    assert.equal(j.fence, 5);
    assert.equal(
      (
        await f.h.db.chapterImport.updateMany({
          where: { id: j.id, fence: 4, holder: "crashed" },
          data: { state: "rejected" },
        })
      ).count,
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("processing deadline rejects with a clear error rather than a partial chapter", async () => {
  const f = await fixture();
  try {
    const data = await comicZip(),
      r = await request(f, data);
    f.archive.put(r.upload.fields.key, data);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    await f.h.db.chapterImport.update({
      where: { id: r.importId },
      data: { startedAt: new Date(f.clock.now().getTime() - 900001) },
    });
    await f.worker.runOnce({ limit: 1 });
    const s = await f.command("GET", `/chapter-imports/${r.importId}`);
    assert.equal(s.body.data.state, "rejected");
    assert.match(s.body.data.errors[0].reason, /15 minute/);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("ambiguous first version timestamp does not guess a source", async () => {
  const f = await fixture();
  try {
    const data = await comicZip(),
      r = await request(f, data);
    f.archive.put(r.upload.fields.key, data, "a", new Date(1));
    f.archive.put(r.upload.fields.key, data, "b", new Date(1));
    const complete = await f.command(
      "POST",
      `/chapter-imports/${r.importId}/completion`,
    );
    assert.equal(complete.status, 409);
    assert.equal(
      (
        await f.h.db.chapterImport.findUniqueOrThrow({
          where: { id: r.importId },
        })
      ).sourceVersionId,
      null,
    );
  } finally {
    await f.h.close();
  }
});
test("a resumed old worker cannot overwrite a job reclaimed by another worker", async () => {
  const f = await fixture();
  try {
    const data = await comicZip(),
      r = await request(f, data);
    f.archive.put(r.upload.fields.key, data);
    await f.command("POST", `/chapter-imports/${r.importId}/completion`);
    let release!: () => void, started!: () => void;
    const blocked = new Promise<void>((resolve) => {
        release = resolve;
      }),
      entered = new Promise<void>((resolve) => {
        started = resolve;
      });
    const read = f.archive.openVersionStream.bind(f.archive);
    let first = true;
    f.archive.openVersionStream = async function* (
      ...args: Parameters<typeof read>
    ) {
      if (first) {
        first = false;
        started();
        await blocked;
      }
      yield* read(...args);
    };
    const old = f.worker.runOnce({ limit: 1 });
    await entered;
    f.clock.advance(60001);
    const fresh = await f.worker.runOnce({ limit: 1 });
    release();
    await old;
    assert.equal(fresh.ready, 1);
    const job = await f.h.db.chapterImport.findUniqueOrThrow({
      where: { id: r.importId },
    });
    assert.equal(job.state, "ready");
    assert.equal(job.fence, 2);
    assert.equal(
      await f.h.db.importAssetReference.count({ where: { importId: job.id } }),
      2,
    );
  } finally {
    await f.h.close();
  }
});
