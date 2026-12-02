import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { ChapterImportWorker } from "../../src/features/chapters/imports/chapter-import-worker";
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../../src/shared/contracts/auth";
import { WorkStatisticsService } from "../../src/features/catalog/work-statistics.service";
import { WorkStatisticsRepository } from "../../src/features/catalog/work-statistics.repository";
import { chapterState } from "../../src/features/chapters/chapter-state";
type F = Awaited<ReturnType<typeof createChapterFixture>>;
async function read(f: F) {
  const p = await f.h
    .resolve<SessionAuthenticator>(SESSION_AUTHENTICATOR)
    .authenticate(f.session.accessToken);
  return f.h
    .resolve<WorkStatisticsService>(WorkStatisticsService)
    .get(p, f.workId);
}
async function asset(f: F, size = 100, state = "ready") {
  const id = randomUUID();
  await f.h.db.mediaAsset.create({
    data: {
      id,
      ownerId: f.session.user.id,
      workId: f.workId,
      purpose: "chapter_page",
      sourceKey: `statistics/${id}`,
      declaredMime: "image/png",
      declaredSize: 999,
      state,
      policyVersion: 1,
      checksum: "a".repeat(64),
      sizeBytes: state === "ready" ? size : null,
      verifiedObjectKey: `verified/${id}`,
      sourceVersionId: "v1",
      width: 100,
      height: 100,
      mime: "image/png",
    },
  });
  return { clientPageId: randomUUID(), assetId: id, fileName: "1.png" };
}
async function save(f: F, c: any, content: any, title = c.title) {
  const { expectedWorkVersion, ...input } = f.chapterInput;
  const r = await f.command(
    "PATCH",
    `/works/${f.workId}/chapters/${c.id}/draft`,
    { ...input, title, content, expectedVersion: c.version },
  );
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.data;
}
test("empty statistics are zero for applicable medium only", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await createChapterFixture(medium);
    try {
      const s = await read(f);
      assert.equal(s.totalChapters, 0);
      assert.equal(s.draftChapters, 0);
      assert.equal(s.publishedChapters, 0);
      assert.equal(s.scheduledChapters, 0);
      assert.equal(s.manuscriptCharacters, medium === "novel" ? 0 : null);
      assert.equal(s.manuscriptPages, medium === "comic" ? 0 : null);
      assert.equal(s.manuscriptBytes, medium === "comic" ? "0" : null);
    } finally {
      await f.h.close();
    }
  }
});
test("novel_utf16_saved_body and published draft identity match editor", async () => {
  const f = await createPublishedFixture();
  try {
    let c = f.chapter;
    assert.equal((await read(f)).publishedChapters, 1);
    assert.equal((await read(f)).draftChapters, 0);
    c = await save(f, c, { kind: "text", body: (f.content as any).body });
    assert.equal((await read(f)).draftChapters, 0);
    for (const body of ["A😀\nViệt", "e\u0301 🌍\r\n  ", "ASCII", ""]) {
      c = await save(f, c, { kind: "text", body });
      const s = await read(f);
      assert.equal(s.manuscriptCharacters, c.draft.content.body.length);
      assert.equal(s.publishedChapters, 1);
      assert.equal(s.draftChapters, 1);
      assert.equal(
        chapterState(
          c.draft,
          { title: f.chapter.title, content: f.content } as any,
          false,
        ),
        "draft",
      );
    }
    c = await save(f, c, f.content, "Title changed");
    assert.equal((await read(f)).draftChapters, 1);
    const { expectedWorkVersion, ...input } = f.chapterInput;
    const r = await f.command(
      "POST",
      `/works/${f.workId}/chapters/${c.id}/schedule`,
      {
        expectedVersion: c.version,
        acceptedGuidelines: true,
        publishAt: new Date(f.clock.now().getTime() + 3600000).toISOString(),
        draft: { ...input, title: c.title, content: f.content },
      },
    );
    assert.equal(r.status, 201, JSON.stringify(r.body));
    let s = await read(f);
    assert.equal(s.publishedChapters, 1);
    assert.equal(s.scheduledChapters, 1);
    assert.equal(s.draftChapters, 0);
    const cancel = await f.command(
      "DELETE",
      `/works/${f.workId}/chapters/${c.id}/schedule`,
      { expectedVersion: r.body.data.version },
    );
    assert.equal(cancel.status, 200, JSON.stringify(cancel.body));
    s = await read(f);
    assert.equal(s.scheduledChapters, 0);
    assert.equal(s.draftChapters, 1);
  } finally {
    await f.h.close();
  }
});
test("comic_saved_slots_only excludes history cover uploads and counts repeated page positions", async () => {
  const f = await createPublishedFixture("comic");
  try {
    const a = await asset(f),
      b = await asset(f, 250);
    await asset(f, 500);
    const content = {
      kind: "pages",
      pages: [a, { ...a, clientPageId: randomUUID() }, b],
    };
    let c = await save(f, f.chapter, content);
    let s = await read(f);
    assert.equal(s.totalChapters, 1);
    assert.equal(s.publishedChapters, 1);
    assert.equal(s.draftChapters, 1);
    assert.equal(s.manuscriptPages, 3);
    assert.equal(s.manuscriptBytes, "450");
    assert.equal(s.manuscriptCharacters, null);
    c = await save(f, c, { kind: "pages", pages: [b, a] });
    s = await read(f);
    assert.equal(s.manuscriptPages, 2);
    assert.equal(s.manuscriptBytes, "350");
    c = await save(f, c, { kind: "pages", pages: [] });
    s = await read(f);
    assert.equal(s.manuscriptPages, 0);
    assert.equal(s.manuscriptBytes, "0");
  } finally {
    await f.h.close();
  }
});
test("comic_ready_transition ignores unready slots and rejects inconsistent verified metadata", async () => {
  const f = await createChapterFixture("comic");
  try {
    const pending = await asset(f, 100, "pending"),
      failed = await asset(f, 100, "rejected");
    const r = await f.createChapter({
      ...f.chapterInput,
      content: {
        kind: "pages",
        pages: [
          pending,
          failed,
          { clientPageId: randomUUID(), fileName: "empty.png", assetId: null },
        ],
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal((await read(f)).manuscriptPages, 0);
    await f.h.db.mediaAsset.update({
      where: { id: pending.assetId },
      data: { state: "ready", sizeBytes: 100 },
    });
    assert.equal((await read(f)).manuscriptBytes, "100");
    assert.equal((await read(f)).manuscriptPages, 1);
    await f.h.db.mediaAsset.update({
      where: { id: pending.assetId },
      data: { sizeBytes: null },
    });
    await assert.rejects(() => read(f));
    await f.h.db.mediaAsset.update({
      where: { id: pending.assetId },
      data: { sizeBytes: 100, ownerId: f.session.user.id },
    });
    assert.equal((await read(f)).manuscriptBytes, "100");
  } finally {
    await f.h.close();
  }
});
test("statistics_snapshot_interleaving keeps title and aggregates consistent across commits", async () => {
  for (const action of ["save", "publish", "delete"] as const) {
    const f = await createPublishedFixture();
    try {
      const repo = f.h.resolve<WorkStatisticsRepository>(
          WorkStatisticsRepository,
        ),
        original = repo.read.bind(repo);
      let entered!: () => void, resume!: () => void;
      const reached = new Promise<void>((r) => (entered = r)),
        barrier = new Promise<void>((r) => (resume = r));
      repo.read = async (tx, owner, id) => {
        await tx.$queryRaw`SELECT id FROM works WHERE id=${id}::uuid`;
        entered();
        await barrier;
        return original(tx, owner, id);
      };
      const reading = read(f);
      const timeout = setTimeout(() => resume(), 5000);
      try {
        await reached;
        const before = (f.content as any).body.length;
        if (action === "save")
          await save(f, f.chapter, { kind: "text", body: "New saved body" });
        else if (action === "publish") {
          const c = await save(f, f.chapter, {
            kind: "text",
            body: "A different publication body. ".repeat(20),
          });
          const r = await f.command(
            "POST",
            `/works/${f.workId}/chapters/${c.id}/publications`,
            { expectedVersion: c.version, acceptedGuidelines: true },
          );
          assert.ok([200, 201].includes(r.status), JSON.stringify(r.body));
        } else {
          const w = await f.work();
          const r = await f.command("DELETE", `/works/${f.workId}`, {
            expectedVersion: w.version,
            confirmationTitle: w.title,
          });
          assert.equal(r.status, 200);
        }
        resume();
        const s = await reading;
        assert.equal(s.manuscriptCharacters, before);
        assert.equal(s.publishedChapters, 1);
        repo.read = original;
        if (action === "delete")
          await assert.rejects(
            () => read(f),
            (e: any) => e.status === 404,
          );
        else assert.notEqual((await read(f)).manuscriptCharacters, before);
      } finally {
        resume();
        clearTimeout(timeout);
        repo.read = original;
        await reading.catch(() => {});
      }
    } finally {
      await f.h.close();
    }
  }
});
test("multiple chapters schedule states and comic identities agree with editor", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await createPublishedFixture(medium);
    try {
      let c = f.chapter;
      if (medium === "comic") {
        c = await save(f, c, f.content);
        assert.equal((await read(f)).draftChapters, 0);
        const second = await asset(f, 200);
        c = await save(f, c, {
          kind: "pages",
          pages: [...(f.content as any).pages, second],
        });
        const pub = await f.command(
          "POST",
          `/works/${f.workId}/chapters/${c.id}/publications`,
          { expectedVersion: c.version, acceptedGuidelines: true },
        );
        assert.equal(pub.status, 201, JSON.stringify(pub.body));
        c = pub.body.data;
        c = await save(f, c, {
          kind: "pages",
          pages: [...c.draft.content.pages].reverse(),
        });
        assert.equal((await read(f)).draftChapters, 1);
      }
      const w = await f.work();
      const r = await f.createChapter({
        ...f.chapterInput,
        title: "Future chapter",
        expectedWorkVersion: w.version,
        content: f.content,
        publication: {
          kind: "later",
          acceptedGuidelines: true,
          publishAt: new Date(f.clock.now().getTime() + 3600000).toISOString(),
        },
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      for (const state of ["queued", "blocked", "retry"]) {
        await f.h.db.chapterSchedule.updateMany({
          where: { chapterId: r.body.data.id },
          data: { state },
        });
        const s = await read(f);
        assert.equal(s.totalChapters, 2);
        assert.equal(s.publishedChapters, 1);
        assert.equal(s.scheduledChapters, 1);
        assert.equal(s.draftChapters, medium === "comic" ? 1 : 0);
      }
      await f.h.db.$transaction(async (tx) => {
        await tx.chapterSchedule.updateMany({
          where: { chapterId: r.body.data.id },
          data: { state: "done" },
        });
        await tx.chapter.update({
          where: { id: r.body.data.id },
          data: { scheduledRevisionId: null },
        });
      });
      let s = await read(f);
      assert.equal(s.scheduledChapters, 0);
      assert.equal(s.draftChapters, medium === "comic" ? 2 : 1);
      await f.h.db.chapterSchedule.updateMany({
        where: { chapterId: r.body.data.id },
        data: { state: "cancelled" },
      });
      s = await read(f);
      assert.equal(s.scheduledChapters, 0);
    } finally {
      await f.h.close();
    }
  }
});
test("ZIP autosaved chapters use the same working-copy statistics as manual Save", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const archive = new FakeArchiveStorage();
    const f = await createChapterFixture(medium, {
      overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
    });
    try {
      const png = await sharp({
        create: { width: 20, height: 30, channels: 3, background: "red" },
      })
        .png()
        .toBuffer();
      const data = zipSync(
        medium === "comic"
          ? { "1.png": png, "2.png": png }
          : { "1-First.txt": strToU8("A😀\nViệt") },
      );
      const r = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
        kind: medium === "comic" ? "comic_zip" : "novel_zip",
        expectedWorkVersion: 1,
        fileName: "chapters.zip",
        sizeBytes: data.length,
        policyVersion: 1,
      });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      archive.put(r.body.data.upload.fields.key, data);
      await f.command(
        "POST",
        `/chapter-imports/${r.body.data.importId}/completion`,
      );
      await f.h.db.chapterImport.update({
        where: { id: r.body.data.importId },
        data: { createdAt: new Date(-Date.now()) },
      });
      await f.h
        .resolve<ChapterImportWorker>(ChapterImportWorker)
        .runOnce({ limit: 1 });
      const committed = await f.command(
        "POST",
        `/chapter-imports/${r.body.data.importId}/commit`,
        {
          expectedWorkVersion: 1,
          policyVersion: 1,
          ...(medium === "comic" ? { title: "First" } : {}),
        },
      );
      assert.equal(committed.status, 201, JSON.stringify(committed.body));
      const before = await read(f);
      assert.equal(before.totalChapters, 1);
      assert.equal(before.draftChapters, 1);
      if (medium === "comic") {
        assert.equal(before.manuscriptPages, 2);
        assert.equal(before.manuscriptBytes, String(png.length * 2));
      } else assert.equal(before.manuscriptCharacters, "A😀\nViệt".length);
      const chapters = await f.h.db.chapter.findMany({
        where: { workId: f.workId },
      });
      const c = await f.h.request({
        method: "GET",
        path: `/api/v1/works/${f.workId}/chapters/${chapters[0].id}/draft`,
        token: f.session.accessToken,
      });
      await save(f, c.body.data, c.body.data.draft.content);
      assert.deepEqual(await read(f), before);
    } finally {
      await f.h.close();
    }
  }
});
