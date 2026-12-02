import { test } from "node:test";
import assert from "node:assert/strict";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("owner preview summaries expose only published titles and no reader activity", async () => {
  const f = await createPublishedFixture("comic"),
    other = await createCatalogFixture();
  try {
    const w = await f.work(),
      path = `/api/v1/me/works/${w.id}/published-chapters`;
    const { expectedWorkVersion, ...draft } = f.chapterInput;
    await f.command("PATCH", `/works/${w.id}/chapters/${f.chapter.id}/draft`, {
      ...draft,
      title: "Secret draft title",
      content: { kind: "pages", pages: [] },
      expectedVersion: f.chapter.version,
    });
    await f.h.db.work.update({
      where: { id: w.id },
      data: { visibility: "hidden" },
    });
    const before = await f.work();
    const req = (token?: string) => f.h.request({ method: "GET", path, token });
    const r = await req(f.session.accessToken);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.length, 1);
    assert.equal(r.body.data[0].title, f.chapter.title);
    assert.deepEqual(Object.keys(r.body.data[0]).sort(), [
      "id",
      "number",
      "publishedAt",
      "title",
    ]);
    assert.equal(r.body.meta.total, 1);
    assert.equal((await req()).status, 401);
    assert.equal((await req(other.session.accessToken)).status, 404);
    assert.equal((await f.work()).version, before.version);
    await f.h.db.work.update({ where: { id: w.id }, data: { locked: true } });
    assert.equal((await req(f.session.accessToken)).status, 404);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
