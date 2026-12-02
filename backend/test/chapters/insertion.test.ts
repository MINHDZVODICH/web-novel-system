import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
test("insert shifts positions and versions while preserving UUID and content", async () => {
  const f = await createChapterFixture();
  try {
    const a = await f.createChapter();
    assert.equal(a.status, 201, JSON.stringify(a.body));
    const b = await f.createChapter({
      ...f.chapterInput,
      title: "Second",
      expectedWorkVersion: 2,
    });
    assert.equal(b.status, 201);
    const inserted = await f.createChapter({
      ...f.chapterInput,
      title: "Inserted",
      number: 1,
      expectedWorkVersion: 3,
    });
    assert.equal(inserted.status, 201);
    assert.equal(inserted.body.data.number, 1);
    const rows = await f.h.db.chapter.findMany({
      where: { workId: f.workId },
      orderBy: { number: "asc" },
    });
    assert.deepEqual(
      rows.map((x) => [x.id, Number(x.number)]),
      [
        [inserted.body.data.id, 1],
        [a.body.data.id, 2],
        [b.body.data.id, 3],
      ],
    );
    assert.equal(rows[1].version, 2);
    const { expectedWorkVersion, ...input } = f.chapterInput;
    assert.equal(
      (
        await f.command(
          "PATCH",
          `/works/${f.workId}/chapters/${a.body.data.id}/draft`,
          { ...input, expectedVersion: 1 },
        )
      ).status,
      409,
    );
  } finally {
    await f.h.close();
  }
});
test("simultaneous creates with one work version cannot both append", async () => {
  const f = await createChapterFixture();
  try {
    const r = await Promise.all([
      f.createChapter(),
      f.createChapter({ ...f.chapterInput, title: "Other" }),
    ]);
    assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      1,
    );
  } finally {
    await f.h.close();
  }
});

test("append beyond 200 chapters has no story quota", async () => {
  const f = await createChapterFixture();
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
    const r = await f.createChapter();
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.number, 202);
  } finally {
    await f.h.close();
  }
});
