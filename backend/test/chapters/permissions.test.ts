import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
test("locked and completed stories reject additions; author write ban preserves owned reading", async () => {
  const f = await createChapterFixture();
  try {
    const a = await f.createChapter();
    assert.equal(a.status, 201);
    await f.h.db.authorRestriction.create({
      data: {
        userId: f.session.user.id,
        kind: "permanent",
        scope: "author_write",
      },
    });
    assert.equal(
      (await f.createChapter({ ...f.chapterInput, expectedWorkVersion: 2 }))
        .status,
      403,
    );
    assert.equal(
      (
        await f.command(
          "GET",
          `/works/${f.workId}/chapters/${a.body.data.id}/draft`,
        )
      ).status,
      200,
    );
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: true },
    });
    assert.equal(
      (
        await f.command(
          "GET",
          `/works/${f.workId}/chapters/${a.body.data.id}/draft`,
        )
      ).status,
      404,
    );
  } finally {
    await f.h.close();
  }
});
test("foreign chapter and unknown work never reveal drafts", async () => {
  const f = await createChapterFixture();
  try {
    assert.equal(
      (
        await f.command(
          "GET",
          `/works/${f.workId}/chapters/${randomUUID()}/draft`,
        )
      ).status,
      404,
    );
    assert.equal(
      (await f.command("GET", `/me/works/${randomUUID()}/chapters`)).status,
      404,
    );
  } finally {
    await f.h.close();
  }
});

test("another author cannot read or modify this work", async () => {
  const f = await createChapterFixture(),
    other = await createChapterFixture();
  try {
    const c = await f.createChapter();
    assert.equal(c.status, 201);
    assert.equal(
      (
        await other.command(
          "GET",
          `/works/${f.workId}/chapters/${c.body.data.id}/draft`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await other.command(
          "POST",
          `/works/${f.workId}/chapters`,
          f.chapterInput,
        )
      ).status,
      404,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("Completed blocks additions and editing never-published draft", async () => {
  const f = await createChapterFixture();
  try {
    const c = await f.createChapter();
    assert.equal(c.status, 201);
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { status: "completed" },
    });
    assert.equal(
      (
        await f.createChapter({
          ...f.chapterInput,
          title: "Next",
          expectedWorkVersion: 2,
        })
      ).status,
      409,
    );
    const { expectedWorkVersion, ...draft } = f.chapterInput;
    assert.equal(
      (
        await f.command(
          "PATCH",
          `/works/${f.workId}/chapters/${c.body.data.id}/draft`,
          { ...draft, expectedVersion: 1 },
        )
      ).status,
      409,
    );
  } finally {
    await f.h.close();
  }
});
