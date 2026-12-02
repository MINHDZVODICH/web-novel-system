import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
const body = "A complete chapter. ".repeat(30);
test("direct first publication saves selected content and makes story public once", async () => {
  const f = await createChapterFixture();
  try {
    const key = randomUUID(),
      input = {
        ...f.chapterInput,
        content: { kind: "text", body },
        publication: { kind: "now", acceptedGuidelines: true },
      },
      r = await f.createChapter(input, key);
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.state, "published");
    assert.equal(r.body.data.publicationIssue, null);
    const w = await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } });
    assert.equal(w.status, "releasing");
    assert.equal(w.visibility, "public");
    assert.equal(w.publishedChapterCount, 1);
    assert.equal(w.releaseYear, f.clock.now().getUTCFullYear());
    assert.equal(w.firstPublishedAt?.getTime(), f.clock.now().getTime());
    assert.equal(
      (await f.createChapter(input, key)).body.data.id,
      r.body.data.id,
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      1,
    );
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${r.body.data.id}`,
        })
      ).body.data.body,
      body,
    );
  } finally {
    await f.h.close();
  }
});
test("failed direct publication never leaves a half-saved new chapter", async () => {
  const f = await createChapterFixture();
  try {
    for (const fields of [
      {
        content: { kind: "text", body: "short" },
        publication: { kind: "now", acceptedGuidelines: true },
      },
      {
        content: { kind: "text", body },
        publication: { kind: "now", acceptedGuidelines: false },
      },
    ])
      assert.equal(
        (await f.createChapter({ ...f.chapterInput, ...fields })).status,
        400,
      );
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .chapterCount,
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("Save preserves old published body; Publish uses current unsaved content; Hidden remains Hidden", async () => {
  const f = await createChapterFixture();
  try {
    const first = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body },
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(first.status, 201);
    const c = first.body.data,
      { expectedWorkVersion, ...draft } = f.chapterInput,
      saved = await f.command(
        "PATCH",
        `/works/${f.workId}/chapters/${c.id}/draft`,
        {
          ...draft,
          title: "A saved edit",
          content: { kind: "text", body: "Saved but not published" },
          expectedVersion: c.version,
        },
      );
    assert.equal(saved.status, 200);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${c.id}`,
        })
      ).body.data.body,
      body,
    );
    const editedBody = "The latest unsaved editor. ".repeat(30),
      r = await f.command(
        "POST",
        `/works/${f.workId}/chapters/${c.id}/publications`,
        {
          expectedVersion: saved.body.data.version,
          acceptedGuidelines: true,
          draft: {
            ...draft,
            title: "Unsaved title",
            content: { kind: "text", body: editedBody },
          },
        },
      );
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${c.id}`,
        })
      ).body.data.body,
      editedBody,
    );
    const work = await f.h.db.work.findUniqueOrThrow({
      where: { id: f.workId },
    });
    assert.equal(work.publishedChapterCount, 1);
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { visibility: "hidden" },
    });
    f.clock.advance(370 * 86400000);
    const logged = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: f.credentials.username, password: f.credentials.password },
    });
    assert.equal(logged.status, 200);
    assert.equal(
      (
        await f.h.request({
          method: "POST",
          path: `/api/v1/works/${f.workId}/chapters/${c.id}/publications`,
          token: logged.body.data.accessToken,
          headers: { "Idempotency-Key": randomUUID() },
          body: {
            expectedVersion: r.body.data.version,
            acceptedGuidelines: true,
          },
        })
      ).status,
      201,
    );
    const after = await f.h.db.work.findUniqueOrThrow({
      where: { id: f.workId },
    });
    assert.equal(after.visibility, "hidden");
    assert.equal(
      after.firstPublishedAt?.getTime(),
      work.firstPublishedAt?.getTime(),
    );
  } finally {
    await f.h.close();
  }
});
test("bulk publish validates all chapters before committing any and rejects duplicate selection", async () => {
  const f = await createChapterFixture();
  try {
    const a = await f.createChapter({
        ...f.chapterInput,
        content: { kind: "text", body },
      }),
      b = await f.createChapter({
        ...f.chapterInput,
        title: "Second",
        expectedWorkVersion: 2,
      }),
      path = `/works/${f.workId}/chapter-publications`,
      items = [
        { chapterId: a.body.data.id, expectedVersion: 1 },
        { chapterId: b.body.data.id, expectedVersion: 1 },
      ];
    assert.equal(
      (
        await f.command("POST", path, {
          kind: "now",
          items,
          expectedWorkVersion: 3,
          acceptedGuidelines: true,
        })
      ).status,
      400,
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      0,
    );
    assert.equal(
      (
        await f.command("POST", path, {
          kind: "now",
          items: [items[0], items[0]],
          expectedWorkVersion: 3,
          acceptedGuidelines: true,
        })
      ).status,
      400,
    );
  } finally {
    await f.h.close();
  }
});
test("Comic publication rejects empty/pending pages and accepts verified selected pages", async () => {
  const f = await createChapterFixture("comic");
  try {
    assert.equal(
      (
        await f.createChapter({
          ...f.chapterInput,
          publication: { kind: "now", acceptedGuidelines: true },
        })
      ).status,
      400,
    );
    const id = randomUUID(),
      a = await f.h.db.mediaAsset.create({
        data: {
          id,
          ownerId: f.session.user.id,
          workId: f.workId,
          policyVersion: 1,
          purpose: "chapter_page",
          sourceKey: `staging/${f.session.user.id}/${id}/page-1-5242880-40000000/upload`,
          declaredMime: "image/png",
          declaredSize: 100,
        },
      }),
      content = {
        kind: "pages",
        pages: [
          { clientPageId: randomUUID(), assetId: a.id, fileName: "1.png" },
        ],
      };
    assert.equal(
      (
        await f.createChapter({
          ...f.chapterInput,
          content,
          publication: { kind: "now", acceptedGuidelines: true },
        })
      ).status,
      400,
    );
    await f.h.db.mediaAsset.update({
      where: { id },
      data: {
        state: "ready",
        sourceVersionId: "v1",
        verifiedObjectKey: `verified/${id}/page.png`,
        checksum: "a".repeat(64),
        width: 320,
        height: 240,
        mime: "image/png",
        sizeBytes: 100,
      },
    });
    const r = await f.createChapter({
      ...f.chapterInput,
      content,
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const read = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${f.workId}/chapters/${r.body.data.id}`,
    });
    assert.equal(read.status, 200);
    assert.equal(read.body.data.medium, "comic");
    assert.equal(read.body.data.body, null);
    assert.equal(read.body.data.pages.length, 1);
    assert.equal(r.body.data.pageAssets?.[0]?.state, "ready");
  } finally {
    await f.h.close();
  }
});

test("invalid unsaved publication rolls back edit; completed story permits republish only", async()=>{
 const f=await createChapterFixture(); try {
 const first=await f.createChapter({...f.chapterInput,content:{kind:"text",body},publication:{kind:"now",acceptedGuidelines:true}}); const c=first.body.data;
 const {expectedWorkVersion,...draft}=f.chapterInput;
 const before=await f.h.db.chapterRevision.count({where:{chapterId:c.id}});
 const bad=await f.command("POST",`/works/${f.workId}/chapters/${c.id}/publications`,{expectedVersion:c.version,acceptedGuidelines:true,draft:{...draft,title:"Changed title",content:{kind:"text",body:"short"}}});
 assert.equal(bad.status,400); assert.equal(await f.h.db.chapterRevision.count({where:{chapterId:c.id}}),before);
 assert.equal((await f.h.db.chapter.findUniqueOrThrow({where:{id:c.id}})).version,c.version);
 await f.h.db.work.update({where:{id:f.workId},data:{status:"completed"}});
 assert.equal((await f.command("POST",`/works/${f.workId}/chapters/${c.id}/publications`,{expectedVersion:c.version,acceptedGuidelines:true})).status,201);
 assert.equal((await f.createChapter({...f.chapterInput,expectedWorkVersion:3,title:"Another",publication:{kind:"now",acceptedGuidelines:true}})).status,409);
 }finally{await f.h.close();}
});
