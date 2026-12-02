import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "../reading/helpers";
import { MEDIA_URL_ACCESS } from "../../src/shared/contracts/media";
import { MediaRepository } from "../../src/features/media/media.repository";
test("review_public_revalidation updates search total and sibling author counts after signing", async () => {
  const f = await readingFixture();
  try {
    const prefix = `recheck-${randomUUID()}`;
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { title: prefix + " A", titleKey: prefix },
    });
    const created = await f.create({ ...f.input, title: prefix + " B" });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const id = created.body.data.id;
    const chap = await f.command("POST", `/works/${id}/chapters`, {
      ...f.chapterInput,
      expectedWorkVersion: 1,
      content: f.content,
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(chap.status, 201, JSON.stringify(chap.body));
    const media = f.h.resolve<any>(MEDIA_URL_ACCESS),
      original = media.access.bind(media);
    let hide = true;
    media.access = async (...args: any[]) => {
      if (hide) {
        hide = false;
        await f.h.db.work.update({
          where: { id },
          data: { visibility: "hidden" },
        });
      }
      return original(...args);
    };
    const r = await f.h.request({
      method: "GET",
      path: "/api/v1/works?q=" + prefix,
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.meta.total, 1);
    assert.deepEqual(
      r.body.data.map((w: any) => w.id),
      [f.workId],
    );
    assert.equal(r.body.data[0].owner.statistics.publishedWorks, 1);
    assert.equal(r.body.data[0].authors[0].publishedChapters, 1);
    await f.h.db.work.update({ where: { id }, data: { visibility: "public" } });
    hide = true;
    const detail = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${f.workId}`,
    });
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.owner.statistics.publishedWorks, 1);
  } finally {
    await f.h.close();
  }
});
test("review_cover_fallback distinguishes signing errors from database failure", async () => {
  const f = await readingFixture();
  try {
    const path = `/api/v1/works/${f.workId}`;
    const sign = f.storage.signAccess.bind(f.storage);
    f.storage.signAccess = async () => {
      throw new Error("signer unavailable");
    };
    const degraded = await f.h.request({ method: "GET", path });
    assert.equal(degraded.status, 200);
    assert.equal(degraded.body.data.coverUrl, null);
    f.storage.signAccess = sign;
    const repo = f.h.resolve<MediaRepository>(MediaRepository),
      find = repo.find.bind(repo);
    repo.find = async () => {
      throw new Error("database unavailable");
    };
    assert.equal((await f.h.request({ method: "GET", path })).status, 503);
    repo.find = find;
  } finally {
    await f.h.close();
  }
});
