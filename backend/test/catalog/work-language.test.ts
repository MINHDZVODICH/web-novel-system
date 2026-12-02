import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";

test("work language persists on create/update and filters public discovery", async () => {
  const f = await createPublishedFixture();
  try {
    const createVi = await f.create({
      ...f.input,
      title: "Vietnamese Story " + randomUUID().slice(0, 6),
      language: "Vietnamese",
    });
    assert.equal(createVi.status, 201, JSON.stringify(createVi.body));
    assert.equal(createVi.body.data.language, "Vietnamese");
    const viWork = createVi.body.data;

    const badCreate = await f.create({
      ...f.input,
      title: "Invalid Lang " + randomUUID().slice(0, 6),
      language: "Other",
    });
    assert.equal(badCreate.status, 400);

    const pub = await f.command("POST", `/works/${viWork.id}/chapters`, {
      ...f.chapterInput,
      title: "Opening",
      content: f.content,
      expectedWorkVersion: viWork.version,
      publication: { kind: "now", acceptedGuidelines: true },
    });
    assert.equal(pub.status, 201, JSON.stringify(pub.body));

    const viDetail = await f.h.request({
      method: "GET",
      path: `/api/v1/catalog/works/novel/${viWork.slug}`,
    });
    assert.equal(viDetail.status, 200);
    assert.equal(viDetail.body.data.language, "Vietnamese");

    const filterVi = await f.h.request({
      method: "GET",
      path: `/api/v1/works?medium=novel&language=vietnamese`,
    });
    assert.equal(filterVi.status, 200);
    assert.ok(filterVi.body.data.some((item: any) => item.id === viWork.id));
    assert.ok(filterVi.body.data.every((item: any) => item.language === "Vietnamese"));

    const filterJa = await f.h.request({
      method: "GET",
      path: `/api/v1/works?medium=novel&language=japanese`,
    });
    assert.equal(filterJa.status, 200);
    assert.ok(!filterJa.body.data.some((item: any) => item.id === viWork.id));

    const badFilter = await f.h.request({
      method: "GET",
      path: `/api/v1/works?medium=novel&language=unknown`,
    });
    assert.equal(badFilter.status, 400);

    const owned = await f.h.request({
      method: "GET",
      path: `/api/v1/works/${viWork.id}/manuscript`,
      token: f.session.accessToken,
    });
    assert.equal(owned.status, 200);

    const updated = await f.command("PATCH", `/works/${viWork.id}`, {
      expectedVersion: owned.body.data.version,
      language: "Chinese (Simplified)",
    });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.language, "Chinese (Simplified)");

    const filterZh = await f.h.request({
      method: "GET",
      path: `/api/v1/works?medium=novel&language=chinese-simplified`,
    });
    assert.equal(filterZh.status, 200);
    assert.ok(filterZh.body.data.some((item: any) => item.id === viWork.id));
  } finally {
    await f.h.close();
  }
});
