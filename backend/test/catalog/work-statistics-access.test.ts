import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Logger } from "@nestjs/common";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createCatalogFixture } from "../helpers/catalog-fixture";
import { WorkStatisticsRepository } from "../../src/features/catalog/work-statistics.repository";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import Ajv from "ajv/dist/2020";
import addFormats from "ajv-formats";
const spec = parse(
  readFileSync(new URL("../../../docs/openapi.yaml", import.meta.url), "utf8"),
);
const ajv = new Ajv({ strict: false });
addFormats(ajv);
ajv.addSchema({ $id: "urn:uc142:http", components: spec.components });
const validate = ajv.compile({
  $ref: "urn:uc142:http#/components/schemas/WorkStatistics",
});
test("statistics_http_contract returns private snapshot and never modifies work or chapter", async () => {
  for (const medium of ["novel", "comic"] as const) {
    const f = await createPublishedFixture(medium);
    try {
      const work = await f.work(),
        chapter = await f.h.db.chapter.findUniqueOrThrow({
          where: { id: f.chapter.id },
        });
      const r = await f.h.request({
        method: "GET",
        path: `/api/v1/works/${f.workId}/statistics`,
        token: f.session.accessToken,
      });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.equal(r.headers["cache-control"], "no-store");
      assert.equal(r.body.success, true);
      assert.equal(r.body.data.title, work.title);
      assert.equal(
        validate(r.body.data),
        true,
        JSON.stringify(validate.errors),
      );
      assert.equal("pendingChapters" in r.body.data, false);
      assert.deepEqual(
        Object.keys(r.body.data).sort(),
        [
          "workId",
          "title",
          "medium",
          "totalChapters",
          "publishedChapters",
          "draftChapters",
          "scheduledChapters",
          "manuscriptCharacters",
          "manuscriptPages",
          "manuscriptBytes",
        ].sort(),
      );
      assert.deepEqual(await f.work(), work);
      assert.deepEqual(
        await f.h.db.chapter.findUniqueOrThrow({ where: { id: chapter.id } }),
        chapter,
      );
    } finally {
      await f.h.close();
    }
  }
});
test("statistics_access_matrix preserves owner reads while refusing foreign admins and revoked access", async () => {
  const f = await createPublishedFixture(),
    other = await createCatalogFixture();
  try {
    const req = (token?: string, id = f.workId) =>
      f.h.request({
        method: "GET",
        path: `/api/v1/works/${id}/statistics`,
        token,
      });
    assert.equal((await req()).status, 401);
    assert.equal((await req(other.session.accessToken)).status, 404);
    await other.h.db.user.update({
      where: { id: other.session.user.id },
      data: { role: "admin" },
    });
    assert.equal((await req(other.session.accessToken)).status, 404);
    for (const data of [
      { status: "draft", visibility: "private" },
      { status: "releasing", visibility: "hidden" },
      { locked: true },
    ]) {
      await f.h.db.work.update({ where: { id: f.workId }, data });
      assert.equal((await req(f.session.accessToken)).status, 200);
    }
    await f.h.db.authorRestriction.create({
      data: {
        userId: f.session.user.id,
        scope: "author_write",
        kind: "permanent",
        reason: "test",
      },
    });
    assert.equal((await req(f.session.accessToken)).status, 200);
    assert.equal(
      (await req(f.session.accessToken, f.workId.toUpperCase())).status,
      200,
    );
    const malformed = await req(f.session.accessToken, "not-a-uuid");
    assert.equal(malformed.status, 400);
    assert.equal(malformed.body.error.code, "VALIDATION_400");
    const missing = await req(f.session.accessToken, randomUUID());
    assert.equal(missing.status, 404);
    assert.equal(missing.body.error.message, "Story not found.");
    assert.equal(missing.body.data, undefined);
    await f.h.db.authorAccess.update({
      where: { userId: f.session.user.id },
      data: { state: "revoked" },
    });
    assert.equal((await req(f.session.accessToken)).status, 403);
    await f.h.db.refreshFamily.update({
      where: { id: f.session.sessionId },
      data: { revokedAt: f.clock.now() },
    });
    assert.equal((await req(f.session.accessToken)).status, 401);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("statistics rejects expired sessions and deleted stories", async () => {
  const f = await createPublishedFixture();
  try {
    const path = `/api/v1/works/${f.workId}/statistics`;
    const w = await f.work();
    const r = await f.command("DELETE", `/works/${f.workId}`, {
      expectedVersion: w.version,
      confirmationTitle: w.title,
    });
    assert.equal(r.status, 200);
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .status,
      404,
    );
    f.clock.advance(31 * 86400000);
    assert.equal(
      (await f.h.request({ method: "GET", path, token: f.session.accessToken }))
        .status,
      401,
    );
  } finally {
    await f.h.close();
  }
});
test("statistics_failure_is_not_zero and logger never includes manuscript or database details", async () => {
  const f = await createPublishedFixture("comic");
  const logs: unknown[] = [];
  const originalLog = Logger.prototype.error;
  Logger.prototype.error = function (...args: unknown[]) {
    logs.push(args);
  };
  try {
    const repo = f.h.resolve<WorkStatisticsRepository>(
        WorkStatisticsRepository,
      ),
      original = repo.read.bind(repo);
    const req = () =>
      f.h.request({
        method: "GET",
        path: `/api/v1/works/${f.workId}/statistics`,
        token: f.session.accessToken,
      });
    repo.read = async () => {
      throw new Error("secret SQL storage key manuscript");
    };
    let r = await req();
    assert.equal(r.status, 503);
    assert.equal(r.body.success, false);
    assert.equal(r.body.data, undefined);
    assert.ok(!JSON.stringify(r.body).includes("secret"));
    repo.read = original;
    const id = (f.content as any).pages[0].assetId;
    await f.h.db.mediaAsset.update({
      where: { id },
      data: { sizeBytes: null },
    });
    r = await req();
    assert.equal(r.status, 503);
    assert.ok(logs.length >= 2);
    assert.ok(!JSON.stringify(logs).includes("secret"));
    assert.ok(!JSON.stringify(logs).includes("storage key"));
  } finally {
    Logger.prototype.error = originalLog;
    await f.h.close();
  }
});
