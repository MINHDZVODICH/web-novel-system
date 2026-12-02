import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("Admin can hide/delete foreign locked work through explicit routes only", async () => {
  const f = await createPublishedFixture("comic"),
    admin = await createCatalogFixture();
  try {
    const path = `/api/v1/admin/works/${f.workId}`;
    const req = (method: string, url: string, body: unknown) =>
      admin.h.request({
        method,
        path: url,
        body,
        token: admin.session.accessToken,
        headers: { "Idempotency-Key": randomUUID() },
      });
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: true },
    });
    let w = await f.work();
    assert.equal(
      (
        await req("PATCH", path + "/visibility", {
          visibility: "hidden",
          expectedVersion: w.version,
          reason: "Content report",
        })
      ).status,
      403,
    );
    await admin.h.db.user.update({
      where: { id: admin.session.user.id },
      data: { role: "admin" },
    });
    const hidden = await req("PATCH", path + "/visibility", {
      visibility: "hidden",
      expectedVersion: w.version,
      reason: "Content report",
    });
    assert.equal(hidden.status, 200, JSON.stringify(hidden.body));
    assert.equal(
      (
        await req("PATCH", path + "/visibility", {
          visibility: "public",
          expectedVersion: hidden.body.data.version,
          reason: "Show",
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await admin.h.request({
          method: "DELETE",
          path: `/api/v1/works/${f.workId}`,
          body: {
            confirmationTitle: w.title,
            expectedVersion: hidden.body.data.version,
          },
          token: admin.session.accessToken,
          headers: { "Idempotency-Key": randomUUID() },
        })
      ).status,
      404,
    );
    const deleted = await req("DELETE", path, {
      confirmationTitle: w.title,
      expectedVersion: hidden.body.data.version,
      reason: "Policy violation",
    });
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(
      await f.h.db.work.findUnique({ where: { id: f.workId } }),
      null,
    );
    const audit = await admin.h.db.auditLog.findFirstOrThrow({
      where: { actorId: admin.session.user.id, action: "work.deleted" },
      orderBy: { createdAt: "desc" },
    });
    assert.equal((audit.metadata as any).reason, "Policy violation");
    await admin.h.db.refreshFamily.updateMany({
      where: { userId: admin.session.user.id },
      data: { revokedAt: new Date() },
    });
    assert.equal(
      (
        await req("DELETE", path, {
          confirmationTitle: w.title,
          expectedVersion: hidden.body.data.version,
          reason: "Again",
        })
      ).status,
      401,
    );
  } finally {
    await f.h.close();
    await admin.h.close();
  }
});
