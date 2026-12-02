import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
test("retry same create key returns original revision and payload change conflicts", async () => {
  const f = await createChapterFixture();
  try {
    const key = randomUUID(),
      a = await f.createChapter(f.chapterInput, key);
    assert.equal(a.status, 201, JSON.stringify(a.body));
    const b = await f.createChapter(f.chapterInput, key);
    assert.deepEqual(b.body.data, a.body.data);
    assert.equal(
      (await f.createChapter({ ...f.chapterInput, title: "Changed" }, key))
        .status,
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
test("save creates immutable revision and duplicate normalized title is rejected", async () => {
  const f = await createChapterFixture();
  try {
    const a = await f.createChapter();
    assert.equal(a.status, 201);
    assert.equal(
      (
        await f.createChapter({
          ...f.chapterInput,
          title: "  CHAPTER ONE ",
          expectedWorkVersion: 2,
        })
      ).status,
      409,
    );
    const { expectedWorkVersion, ...input } = f.chapterInput;
    const b = await f.command(
      "PATCH",
      `/works/${f.workId}/chapters/${a.body.data.id}/draft`,
      { ...input, title: "Renamed", expectedVersion: 1 },
    );
    assert.equal(b.status, 200, JSON.stringify(b.body));
    assert.equal(b.body.data.version, 2);
    const old = await f.h.db.chapterRevision.findUniqueOrThrow({
      where: { id: a.body.data.draftRevisionId },
    });
    assert.equal(old.title, "Chapter one");
    assert.equal(
      (await f.createChapter({ ...f.chapterInput, expectedWorkVersion: 3 }))
        .status,
      201,
    );
  } finally {
    await f.h.close();
  }
});

test("explicit append number is the same idempotent command as default append", async () => {
  const f = await createChapterFixture();
  try {
    const key = randomUUID(),
      r = await f.createChapter(f.chapterInput, key);
    assert.equal(r.status, 201);
    const retry = await f.createChapter({ ...f.chapterInput, number: 1 }, key);
    assert.equal(retry.status, 201);
    assert.equal(retry.body.data.id, r.body.data.id);
  } finally {
    await f.h.close();
  }
});
test("editing published content preserves reader pointer and reserved title", async () => {
  const f = await createChapterFixture();
  try {
    const r = await f.createChapter();
    assert.equal(r.status, 201);
    await f.h.db.chapter.update({
      where: { id: r.body.data.id },
      data: {
        publishedRevisionId: r.body.data.draftRevisionId,
        publishedAt: f.clock.now(),
      },
    });
    const { expectedWorkVersion, ...draft } = f.chapterInput;
    const saved = await f.command(
      "PATCH",
      `/works/${f.workId}/chapters/${r.body.data.id}/draft`,
      {
        ...draft,
        title: "New editor title",
        content: { kind: "text", body: "A new draft" },
        expectedVersion: 1,
      },
    );
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.state, "draft");
    assert.equal(
      saved.body.data.publishedRevisionId,
      r.body.data.draftRevisionId,
    );
    assert.equal(
      (
        await f.h.db.chapterRevision.findUniqueOrThrow({
          where: { id: r.body.data.draftRevisionId },
        })
      ).title,
      "Chapter one",
    );
    assert.equal(
      (await f.createChapter({ ...f.chapterInput, expectedWorkVersion: 3 }))
        .status,
      409,
    );
  } finally {
    await f.h.close();
  }
});
