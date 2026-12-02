import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
for (const medium of ["novel", "comic"] as const)
  test(`${medium} empty draft roundtrips without publishing`, async () => {
    const f = await createChapterFixture(medium);
    try {
      assert.equal(
        await f.h.db.chapter.count({ where: { workId: f.workId } }),
        0,
      );
      const r = await f.createChapter();
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const d = r.body.data;
      assert.equal(d.number, 1);
      assert.equal(d.state, "draft");
      assert.equal(d.workVersion, 2);
      const read = await f.command(
        "GET",
        `/works/${f.workId}/chapters/${d.id}/draft`,
      );
      assert.equal(read.status, 200);
      assert.deepEqual(read.body.data.draft.content, f.chapterInput.content);
      const work = await f.h.db.work.findUniqueOrThrow({
        where: { id: f.workId },
      });
      assert.equal(work.chapterCount, 1);
      assert.equal(work.visibility, "private");
      const list = await f.command("GET", `/me/works/${f.workId}/chapters`);
      assert.equal(list.status, 200);
      assert.equal(list.body.data.length, 1);
      assert.equal(list.body.data[0].draft, undefined);
    } finally {
      await f.h.close();
    }
  });
test("runtime rejects UTF16 overflow, mixed media, duplicate page IDs and editable number", async () => {
  const f = await createChapterFixture();
  try {
    for (const extra of [
      { title: "😀".repeat(51) },
      { content: { kind: "pages", pages: [] }, sourceMode: "images" },
      { content: { kind: "text", body: "😀".repeat(25001) } },
    ])
      assert.equal(
        (await f.createChapter({ ...f.chapterInput, ...extra })).status,
        400,
      );
    const r = await f.createChapter();
    assert.equal(r.status, 201);
    const { expectedWorkVersion, ...input } = f.chapterInput;
    assert.equal(
      (
        await f.command(
          "PATCH",
          `/works/${f.workId}/chapters/${r.body.data.id}/draft`,
          { ...input, expectedVersion: 1, number: 2 },
        )
      ).status,
      400,
    );
  } finally {
    await f.h.close();
  }
});

test("comic saves unfinished slots and protects referenced images from cleanup", async () => {
  const f = await createChapterFixture("comic");
  try {
    const a = await f.h.db.mediaAsset.create({
      data: {
        ownerId: f.session.user.id,
        workId: f.workId,
        policyVersion: 1,
        purpose: "chapter_page",
        sourceKey: "staging/" + randomUUID(),
        declaredMime: "image/png",
        declaredSize: 100,
        state: "rejected",
        createdAt: new Date(f.clock.now().getTime() - 86400001),
      },
    });
    const r = await f.createChapter({
      ...f.chapterInput,
      content: {
        kind: "pages",
        pages: [
          { clientPageId: randomUUID(), assetId: a.id, fileName: "1.png" },
          { clientPageId: randomUUID(), assetId: null, fileName: "2.png" },
        ],
      },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.ok(r.body.data.warnings.length);
    const { MediaCleanupService } =
      await import("../../src/features/media/media-cleanup.service");
    await f.h
      .resolve<InstanceType<typeof MediaCleanupService>>(MediaCleanupService)
      .sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "rejected",
    );
  } finally {
    await f.h.close();
  }
});
test("maximum UTF16 novel content survives the HTTP body limit", async () => {
  const f = await createChapterFixture();
  try {
    const r = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body: "界".repeat(50000) },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  } finally {
    await f.h.close();
  }
});
test("new revisions cannot choose an obsolete server policy", async () => {
  const f = await createChapterFixture();
  try {
    const c = await f.createChapter();
    assert.equal(c.status, 201);
    const policy = await f.h.db.chapterMediaPolicy.findUniqueOrThrow({
      where: { version: 1 },
    });
    await f.h.db.chapterMediaPolicy.upsert({
      where: { version: 1001 },
      create: { version: 1001, rules: policy.rules! },
      update: {},
    });
    await f.h.db.chapterMediaPolicyCurrent.update({
      where: { name: "chapter_pages" },
      data: { version: 1001 },
    });
    try {
      const { expectedWorkVersion, ...draft } = f.chapterInput;
      const stale = await f.command(
        "PATCH",
        `/works/${f.workId}/chapters/${c.body.data.id}/draft`,
        { ...draft, expectedVersion: 1 },
      );
      assert.equal(stale.status, 409);
      assert.equal(
        (
          await f.h.db.chapter.findUniqueOrThrow({
            where: { id: c.body.data.id },
          })
        ).version,
        1,
      );
      const current = await f.command(
        "PATCH",
        `/works/${f.workId}/chapters/${c.body.data.id}/draft`,
        { ...draft, policyVersion: 1001, expectedVersion: 1 },
      );
      assert.equal(current.status, 200);
      assert.equal(current.body.data.draft.policyVersion, 1001);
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
test("valid Unicode title remains valid after lowercase title-key expansion", async () => {
  const f = await createChapterFixture();
  try {
    const r = await f.createChapter({
      ...f.chapterInput,
      title: "İ".repeat(100),
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
  } finally {
    await f.h.close();
  }
});
test("page UUID normalization rejects the same slot supplied with different casing", async () => {
  const f = await createChapterFixture("comic");
  try {
    const id = "5ead65fe-4108-4d43-8401-a207e980ac2d",
      r = await f.createChapter({
        ...f.chapterInput,
        content: {
          kind: "pages",
          pages: [
            { clientPageId: id, assetId: null, fileName: "1.png" },
            {
              clientPageId: id.toUpperCase(),
              assetId: null,
              fileName: "2.png",
            },
          ],
        },
      });
    assert.equal(r.status, 400, JSON.stringify(r.body));
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("invalid database text is rejected as input instead of an unknown save error", async () => {
  const f = await createChapterFixture();
  try {
    for (const body of ["null\u0000byte", "unpaired\ud800surrogate"]) {
      const r = await f.createChapter({
        ...f.chapterInput,
        content: { kind: "text", body },
      });
      assert.equal(r.status, 400, JSON.stringify(r.body));
    }
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
