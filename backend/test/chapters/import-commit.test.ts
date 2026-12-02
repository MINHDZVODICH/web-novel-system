import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { zipSync, strToU8 } from "fflate";
import sharp from "sharp";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { FakeArchiveStorage } from "../helpers/fake-archive-storage";
import { ARCHIVE_STORAGE } from "../../src/core/storage/archive-storage";
import { ChapterImportWorker } from "../../src/features/chapters/imports/chapter-import-worker";
import { APP_CONFIG, type AppConfig } from "../../src/config/env";
async function fixture(medium: "novel" | "comic" = "comic") {
  const archive = new FakeArchiveStorage(),
    f = await createChapterFixture(medium, {
      overrides: [{ provide: ARCHIVE_STORAGE, useValue: archive }],
    });
  return { ...f, archive };
}
async function ready(
  f: Awaited<ReturnType<typeof fixture>>,
  files?: Record<string, Uint8Array>,
  chapterId?: string,
) {
  const png = await sharp({
      create: { width: 20, height: 30, channels: 3, background: "red" },
    })
      .png()
      .toBuffer(),
    data = zipSync(files ?? { "1.png": png, "2.png": png }),
    work = await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }),
    chapter = chapterId
      ? await f.h.db.chapter.findUniqueOrThrow({ where: { id: chapterId } })
      : null;
  const r = await f.command("POST", `/works/${f.workId}/chapter-imports`, {
    kind: work.medium === "novel" ? "novel_zip" : "comic_zip",
    expectedWorkVersion: work.version,
    ...(chapter ? { chapterId, expectedVersion: chapter.version } : {}),
    fileName: "chapters.zip",
    sizeBytes: data.length,
    policyVersion: 1,
  });
  assert.equal(r.status, 201, JSON.stringify(r.body));
  // Prioritize this fixture over durable jobs left by earlier test runs.
  await f.h.db.chapterImport.update({
    where: { id: r.body.data.importId },
    data: { createdAt: new Date(-Date.now()) },
  });
  f.archive.put(r.body.data.upload.fields.key, data);
  await f.command(
    "POST",
    `/chapter-imports/${r.body.data.importId}/completion`,
  );
  await f.h
    .resolve<ChapterImportWorker>(ChapterImportWorker)
    .runOnce({ limit: 1 });
  assert.equal(
    (
      await f.h.db.chapterImport.findUniqueOrThrow({
        where: { id: r.body.data.importId },
      })
    ).state,
    "ready",
  );
  return r.body.data.importId as string;
}

test("Direct novel ZIP appends drafts in filename order and replays the same request", async () => {
  const f = await fixture("novel");
  try {
    const existing = await f.createChapter();
    assert.equal(existing.status, 201, JSON.stringify(existing.body));
    const workVersion = existing.body.data.workVersion;
    const origin = f.h.resolve<AppConfig>(APP_CONFIG).webOrigin;
    const path = `/api/v1/works/${f.workId}/chapter-imports/direct`;
    const key = randomUUID();
    const send = (files: Record<string, Uint8Array>, idempotencyKey = key) => {
      const form = new FormData();
      form.set("expectedWorkVersion", String(workVersion));
      const archive = zipSync(files, { mtime: new Date("2026-01-01T00:00:00Z") });
      form.set("file", new Blob([Buffer.from(archive)]), "chapters.zip");
      return fetch(f.h.baseUrl + path, {
        method: "POST",
        headers: {
          Origin: origin,
          Authorization: `Bearer ${f.session.accessToken}`,
          "Idempotency-Key": idempotencyKey,
        },
        body: form,
      });
    };
    const valid = {
      "20-Second imported chapter.md": strToU8("Second chapter body"),
      "10-First imported chapter.txt": strToU8("First chapter body"),
    };
    const rejected = await send({ ...valid, "invalid.txt": strToU8("Invalid") }, randomUUID());
    assert.equal(rejected.status, 400, await rejected.text());
    assert.equal(await f.h.db.chapter.count({ where: { workId: f.workId } }), 1);

    const response = await send(valid);
    const payload = await response.json();
    assert.equal(response.status, 201, JSON.stringify(payload));
    assert.deepEqual(payload.data, {
      importedCount: 2,
      workVersion: workVersion + 1,
    });
    const replay = await send(valid);
    const replayPayload = await replay.json();
    assert.equal(replay.status, 201, JSON.stringify(replayPayload));
    assert.deepEqual(replayPayload.data, payload.data);
    const chapters = await f.command("GET", `/me/works/${f.workId}/chapters?direction=asc`);
    assert.equal(chapters.status, 200);
    assert.deepEqual(chapters.body.data.map(({ number, title, state }: { number: number; title: string; state: string }) => ({ number, title, state })), [
      { number: 1, title: "Chapter one", state: "draft" },
      { number: 2, title: "First imported chapter", state: "draft" },
      { number: 3, title: "Second imported chapter", state: "draft" },
    ]);
  } finally {
    await f.h.close();
  }
});

test("Comic ZIP commit creates exactly one chapter and preserves current title", async () => {
  const f = await fixture();
  try {
    const id = await ready(f),
      key = randomUUID(),
      body = {
        expectedWorkVersion: 1,
        title: "Editor title",
        policyVersion: 1,
      },
      r = await f.command("POST", `/chapter-imports/${id}/commit`, body, key);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.title, "Editor title");
    assert.equal(r.body.data.draft.sourceMode, "zip");
    assert.equal(r.body.data.draft.content.pages.length, 2);
    const retry = await f.command(
      "POST",
      `/chapter-imports/${id}/commit`,
      body,
      key,
    );
    assert.deepEqual(retry.body.data, r.body.data);
    assert.equal(
      (await f.command("POST", `/chapter-imports/${id}/commit`, body)).body.data
        .id,
      r.body.data.id,
    );
    assert.equal(
      (
        await f.command("POST", `/chapter-imports/${id}/commit`, {
          ...body,
          title: "Different",
        })
      ).status,
      409,
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("Comic ZIP commits into existing chapter without another chapter or published pointer change", async () => {
  const f = await fixture();
  try {
    const c = await f.createChapter();
    assert.equal(c.status, 201);
    const id = await ready(f, undefined, c.body.data.id),
      r = await f.command("POST", `/chapter-imports/${id}/commit`, {
        expectedVersion: 1,
        title: "Title changed while uploading",
        policyVersion: 1,
      });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.id, c.body.data.id);
    assert.equal(r.body.data.version, 2);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("Novel ZIP duplicate title rolls back entire insertion and counts", async () => {
  const f = await fixture("novel");
  try {
    const c = await f.createChapter();
    assert.equal(c.status, 201);
    const id = await ready(f, {
      "1-Inserted.txt": strToU8("First draft"),
      "2-Chapter one.txt": strToU8("Conflicting draft"),
    });
    const r = await f.command("POST", `/chapter-imports/${id}/commit`, {
      expectedWorkVersion: 2,
      policyVersion: 1,
    });
    assert.equal(r.status, 409);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      1,
    );
    const original = await f.h.db.chapter.findUniqueOrThrow({
      where: { id: c.body.data.id },
    });
    assert.equal(Number(original.number), 1);
    assert.equal(original.version, 1);
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .version,
      2,
    );
    assert.equal(
      (await f.h.db.chapterImport.findUniqueOrThrow({ where: { id } })).state,
      "ready",
    );
  } finally {
    await f.h.close();
  }
});
test("Novel ZIP insertion is atomic beyond chapter 200", async () => {
  const f = await fixture("novel");
  try {
    const rows = Array.from({ length: 201 }, (_, i) => ({
      id: randomUUID(),
      draftRevisionId: randomUUID(),
      number: BigInt(i + 1),
      workId: f.workId,
    }));
    await f.h.db.$transaction(async (tx) => {
      await tx.chapter.createMany({ data: rows });
      await tx.chapterRevision.createMany({
        data: rows.map((r) => ({
          id: r.draftRevisionId,
          chapterId: r.id,
          sequence: 1,
          title: "",
          titleKey: "",
          content: { kind: "text", body: "" },
          sourceMode: "text",
          policyVersion: 1,
        })),
      });
      await tx.work.update({
        where: { id: f.workId },
        data: { chapterCount: 201 },
      });
    });
    const id = await ready(f, {
        "201-First.txt": strToU8("First draft"),
        "202-Second.txt": strToU8("Second draft"),
      }),
      r = await f.command("POST", `/chapter-imports/${id}/commit`, {
        expectedWorkVersion: 1,
        policyVersion: 1,
      });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.deepEqual(
      r.body.data.items.map((x: any) => x.number),
      [201, 202],
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .chapterCount,
      203,
    );
    const shifted = await f.h.db.chapter.findUniqueOrThrow({
      where: { id: rows[200].id },
    });
    assert.equal(Number(shifted.number), 203);
    assert.equal(shifted.version, 2);
  } finally {
    await f.h.close();
  }
});
test("ZIP commit rejects ban, stale version and expiration without partial reference writes", async () => {
  const f = await fixture();
  try {
    const id = await ready(f);
    assert.equal(
      (
        await f.command("POST", `/chapter-imports/${id}/commit`, {
          expectedWorkVersion: 999,
          policyVersion: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await f.command("POST", `/chapter-imports/${id}/commit`, {
          expectedWorkVersion: 1,
          title: "x".repeat(101),
          policyVersion: 1,
        })
      ).status,
      400,
    );
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    assert.equal(
      (
        await f.command("POST", `/chapter-imports/${id}/commit`, {
          expectedWorkVersion: 1,
          policyVersion: 1,
        })
      ).status,
      403,
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
    assert.equal(
      await f.h.db.chapterAssetReference.count({
        where: {
          assetId: {
            in: (
              await f.h.db.importAssetReference.findMany({
                where: { importId: id },
              })
            ).map((r) => r.assetId),
          },
        },
      }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("foreign or expired ZIP cannot create a chapter", async () => {
  const f = await fixture(),
    other = await fixture();
  try {
    const id = await ready(f),
      body = { expectedWorkVersion: 1, policyVersion: 1 };
    assert.equal(
      (await other.command("POST", `/chapter-imports/${id}/commit`, body))
        .status,
      404,
    );
    await f.h.db.chapterImport.update({
      where: { id },
      data: { expiresAt: new Date(f.clock.now().getTime() - 1) },
    });
    assert.equal(
      (await f.command("POST", `/chapter-imports/${id}/commit`, body)).status,
      409,
    );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("same owner after reauthentication can reconcile the same committed import", async () => {
  const f = await fixture();
  try {
    const id = await ready(f),
      key = randomUUID(),
      body = { expectedWorkVersion: 1, policyVersion: 1 },
      saved = await f.command(
        "POST",
        `/chapter-imports/${id}/commit`,
        body,
        key,
      );
    assert.equal(saved.status, 201);
    const logged = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: f.credentials.username, password: f.credentials.password },
    });
    assert.equal(logged.status, 200);
    const retry = await f.h.request({
      method: "POST",
      path: `/api/v1/chapter-imports/${id}/commit`,
      body,
      headers: { "Idempotency-Key": key },
      token: logged.body.data.accessToken,
    });
    assert.equal(retry.status, 201);
    assert.equal(retry.body.data.id, saved.body.data.id);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      1,
    );
  } finally {
    await f.h.close();
  }
});
