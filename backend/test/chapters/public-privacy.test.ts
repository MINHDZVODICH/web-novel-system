import { test } from "node:test";
import assert from "node:assert/strict";
import { createChapterFixture } from "../helpers/chapter-fixture";
const body = "A public chapter. ".repeat(30);
test("public list and stable ID links never reveal drafts or private work metadata", async () => {
  const f = await createChapterFixture();
  try {
    const hidden = await f.createChapter();
    assert.equal(hidden.status, 201);
    const pub = await f.createChapter({
      ...f.chapterInput,
      title: "Public",
      expectedWorkVersion: 2,
      content: { kind: "text", body },
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(pub.status, 201);
    const list = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${f.workId}/chapters`,
    });
    assert.equal(list.status, 200);
    assert.equal(list.body.meta.total, 1);
    assert.equal(list.body.data[0].id, pub.body.data.id);
    assert.equal(list.body.data[0].body, undefined);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${hidden.body.data.id}`,
        })
      ).status,
      404,
    );
    await f.createChapter({
      ...f.chapterInput,
      title: "Inserted",
      number: 1,
      expectedWorkVersion: pub.body.data.workVersion,
    });
    const stable = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${f.workId}/chapters/${pub.body.data.id}`,
    });
    assert.equal(stable.status, 200);
    assert.equal(stable.body.data.number, 3);
    assert.equal(stable.body.data.body, body);
    assert.equal(stable.body.data.draft, undefined);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/reading/works/${f.workId}/chapters/3`,
        })
      ).body.data.id,
      pub.body.data.id,
    );
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: true },
    });
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters`,
        })
      ).status,
      404,
    );
  } finally {
    await f.h.close();
  }
});
