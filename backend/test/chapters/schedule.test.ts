import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createChapterFixture } from "../helpers/chapter-fixture";
const body = "A complete scheduled chapter. ".repeat(20);
const later = (at: Date) => ({
  kind: "later",
  acceptedGuidelines: true,
  publishAt: at.toISOString(),
});
test("create later saves an unpublished future snapshot without day limit", async () => {
  const f = await createChapterFixture();
  try {
    const at = new Date(f.clock.now().getTime() + 370 * 86400000);
    const r = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body },
      publication: later(at),
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.body.data.state, "scheduled");
    assert.equal(r.body.data.scheduledAt, at.toISOString());
    assert.equal(r.body.data.publishedRevisionId, null);
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .visibility,
      "private",
    );
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${r.body.data.id}`,
        })
      ).status,
      404,
    );
  } finally {
    await f.h.close();
  }
});
test("schedule selected edit freezes the revision; Save warns; Cancel preserves draft and reader version", async () => {
  const f = await createChapterFixture();
  try {
    const first = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body },
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(first.status, 201);
    const c = first.body.data,
      path = `/works/${f.workId}/chapters/${c.id}`;
    const { expectedWorkVersion, ...draft } = f.chapterInput;
    const updated = body + "Next version.";
    const s = await f.command("POST", path + "/schedule", {
      expectedVersion: c.version,
      acceptedGuidelines: true,
      publishAt: new Date(f.clock.now().getTime() + 3600000).toISOString(),
      draft: { ...draft, content: { kind: "text", body: updated } },
    });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    assert.equal(s.body.data.state, "scheduled");
    const save = await f.command("PATCH", path + "/draft", {
      ...draft,
      expectedVersion: s.body.data.version,
    });
    assert.equal(save.status, 409);
    assert.equal(
      save.body.error.message,
      "The current version is scheduled for publication.",
    );
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1" + path })).body.data
        .body,
      body,
    );
    const cancelled = await f.command("DELETE", path + "/schedule", {
      expectedVersion: s.body.data.version,
    });
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(cancelled.body.data.draft.content.body, updated);
    assert.equal(cancelled.body.data.state, "draft");
    assert.equal(
      (await f.h.request({ method: "GET", path: "/api/v1" + path })).body.data
        .body,
      body,
    );
  } finally {
    await f.h.close();
  }
});
test("invalid schedule date and invalid chapter content leave no job or half-save", async () => {
  const f = await createChapterFixture();
  try {
    for (const publishAt of [
      f.clock.now().toISOString(),
      "invalid",
      undefined,
    ]) {
      const r = await f.createChapter({
        ...f.chapterInput,
        content: { kind: "text", body },
        publication: { kind: "later", acceptedGuidelines: true, publishAt },
      });
      assert.equal(r.status, 400, JSON.stringify(r.body));
    }
    assert.equal(
      await f.h.db.chapter.count({ where: { workId: f.workId } }),
      0,
    );
    const c = await f.createChapter();
    const path = `/works/${f.workId}/chapters/${c.body.data.id}/schedule`;
    const bad = await f.command("POST", path, {
      expectedVersion: 1,
      acceptedGuidelines: true,
      publishAt: new Date(f.clock.now().getTime() + 10000).toISOString(),
    });
    assert.equal(bad.status, 400);
    assert.equal(
      await f.h.db.chapterSchedule.count({
        where: { chapterId: c.body.data.id },
      }),
      0,
    );
    assert.equal(
      (
        await f.h.db.chapter.findUniqueOrThrow({
          where: { id: c.body.data.id },
        })
      ).version,
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("bulk schedule rejects one invalid chapter atomically and cancellation affects only one job", async () => {
  const f = await createChapterFixture();
  try {
    const a = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body },
    });
    const b = await f.createChapter({
      ...f.chapterInput,
      title: "Chapter two",
      content: { kind: "text", body },
      expectedWorkVersion: 2,
    });
    const items = [a, b].map((x) => ({
      chapterId: x.body.data.id,
      expectedVersion: 1,
    }));
    const path = `/works/${f.workId}/chapter-publications`;
    const request = {
      kind: "later",
      items: [...items, { chapterId: randomUUID(), expectedVersion: 1 }],
      expectedWorkVersion: 3,
      acceptedGuidelines: true,
      publishAt: new Date(f.clock.now().getTime() + 10000).toISOString(),
    };
    assert.equal((await f.command("POST", path, request)).status, 404);
    assert.equal(
      await f.h.db.chapterSchedule.count({
        where: { actorId: f.session.user.id },
      }),
      0,
    );
    const s = await f.command("POST", path, { ...request, items });
    assert.equal(s.status, 201, JSON.stringify(s.body));
    assert.equal(s.body.data.length, 2);
    const cancel = await f.command(
      "DELETE",
      `/works/${f.workId}/chapters/${a.body.data.id}/schedule`,
      { expectedVersion: s.body.data[0].version },
    );
    assert.equal(cancel.status, 200);
    assert.equal(
      await f.h.db.chapterSchedule.count({
        where: { actorId: f.session.user.id, state: "queued" },
      }),
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("replaying the same schedule command after publishAt returns the original receipt", async () => {
  const f = await createChapterFixture();
  try {
    const c = await f.createChapter({
      ...f.chapterInput,
      content: { kind: "text", body },
    });
    const key = randomUUID(),
      input = {
        expectedVersion: c.body.data.version,
        acceptedGuidelines: true,
        publishAt: new Date(f.clock.now().getTime() + 1000).toISOString(),
      };
    const path = `/works/${f.workId}/chapters/${c.body.data.id}/schedule`;
    const first = await f.command("POST", path, input, key);
    assert.equal(first.status, 201);
    f.clock.advance(2000);
    const replay = await f.command("POST", path, input, key);
    assert.equal(replay.status, 201, JSON.stringify(replay.body));
    assert.equal(
      replay.body.data.scheduledRevisionId,
      first.body.data.scheduledRevisionId,
    );
  } finally {
    await f.h.close();
  }
});
test("other author cannot inspect or cancel another author's scheduled chapter", async () => {
  const a = await createChapterFixture(),
    b = await createChapterFixture();
  try {
    const r = await a.createChapter({
      ...a.chapterInput,
      content: { kind: "text", body },
      publication: later(new Date(a.clock.now().getTime() + 60000)),
    });
    assert.equal(r.status, 201);
    const path = `/works/${a.workId}/chapters/${r.body.data.id}`;
    const owned = await b.command("GET", path + "/draft");
    assert.equal(owned.status, 404);
    assert.equal(JSON.stringify(owned.body).includes(body), false);
    const cancel = await b.command("DELETE", path + "/schedule", {
      expectedVersion: r.body.data.version,
    });
    assert.equal(cancel.status, 404);
    assert.equal(
      JSON.stringify(cancel.body).includes(r.body.data.title),
      false,
    );
    const pub = await b.h.request({ method: "GET", path: "/api/v1" + path });
    assert.equal(pub.status, 404);
  } finally {
    await a.h.close();
    await b.h.close();
  }
});
