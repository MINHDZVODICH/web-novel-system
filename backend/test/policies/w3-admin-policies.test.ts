import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionFixture } from "../helpers/session-fixture";
import { backupPolicies, blocks } from "./fixtures";

test("admin policies require DB admin role, enforce expectedVersion, preserve revisions, and restore baseline", async () => {
  const reader = await createSessionFixture();
  const adminFix = await createSessionFixture();
  const restore = await backupPolicies(reader.h.db);
  try {
    await reader.h.db.$transaction(async (tx) => {
      await tx.policyRevision.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      await tx.policyDocument.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      await tx.policyDocument.create({
        data: { slug: "rules", version: 1, blocks },
      });
      await tx.policyRevision.create({
        data: { slug: "rules", version: 1, blocks },
      });
    });

    await adminFix.h.db.user.update({
      where: { id: adminFix.session.user.id },
      data: { role: "admin" },
    });
    const adminLogin = await adminFix.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: {
        login: adminFix.input.username,
        password: adminFix.input.password,
      },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.data.accessToken as string;

    // Fake admin-token & non-admin reader denied
    assert.equal(
      (
        await reader.h.request({
          method: "GET",
          path: "/api/v1/admin/policies/rules",
          token: "admin-token",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await reader.h.request({
          method: "GET",
          path: "/api/v1/admin/policies/rules",
          token: reader.session.accessToken,
        })
      ).status,
      403,
    );

    // author-terms is not editable via admin/policies
    assert.equal(
      (
        await adminFix.h.request({
          method: "GET",
          path: "/api/v1/admin/policies/author-terms",
          token: adminToken,
        })
      ).status,
      404,
    );

    // Admin reads baseline v1
    const get1 = await adminFix.h.request({
      method: "GET",
      path: "/api/v1/admin/policies/rules",
      token: adminToken,
    });
    assert.equal(get1.status, 200);
    assert.equal(get1.body.data.version, 1);

    // Admin updates to v2
    const put2 = await adminFix.h.request({
      method: "PUT",
      path: "/api/v1/admin/policies/rules",
      token: adminToken,
      body: {
        expectedVersion: 1,
        blocks: [
          { tag: "h1", text: "Updated Rules" },
          { tag: "p", text: "Be respectful." },
        ],
      },
    });
    assert.equal(put2.status, 200, JSON.stringify(put2.body));
    assert.equal(put2.body.data.version, 2);

    // Stale expectedVersion returns 409
    assert.equal(
      (
        await adminFix.h.request({
          method: "PUT",
          path: "/api/v1/admin/policies/rules",
          token: adminToken,
          body: {
            expectedVersion: 1,
            blocks: [{ tag: "h1", text: "Stale" }],
          },
        })
      ).status,
      409,
    );

    // Public GET /policies/rules reads v2
    const pub2 = await reader.h.request({
      method: "GET",
      path: "/api/v1/policies/rules",
    });
    assert.equal(pub2.status, 200);
    assert.equal(pub2.body.data.version, 2);
    assert.equal(pub2.body.data.blocks[0].text, "Updated Rules");

    // Admin restores baseline as NEW version 3 (v1 and v2 preserved)
    const rest3 = await adminFix.h.request({
      method: "POST",
      path: "/api/v1/admin/policies/rules/restorations",
      token: adminToken,
      body: { expectedVersion: 2 },
    });
    assert.equal(rest3.status, 200, JSON.stringify(rest3.body));
    assert.equal(rest3.body.data.version, 3);
    assert.equal(rest3.body.data.blocks[0].text, get1.body.data.blocks[0].text);

    const revisions = await adminFix.h.db.policyRevision.findMany({
      where: { slug: "rules" },
      orderBy: { version: "asc" },
    });
    assert.deepEqual(
      revisions.map((r) => r.version),
      [1, 2, 3],
    );
  } finally {
    await restore();
    await adminFix.h.close();
    await reader.h.close();
  }
});
