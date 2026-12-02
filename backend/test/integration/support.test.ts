import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createW3Harness } from "./w3-harness";

test("support contact rate limit, admin contact/feedback versioned review, and admin-token denial", async () => {
  const h = await createW3Harness();
  try {
    const reader = await h.registerUser("member");
    const admin = await h.registerUser("admin");
    const contactEmail = `${randomUUID().slice(0, 8)}@contact.test`;

    // Invalid bearer on public contact fails closed
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/contact-messages",
          token: "user-victim",
          body: { message: "Spoofed token" },
        })
      ).status,
      401,
    );

    // Public contact succeeds up to 3 times per 15 min, 4th gets 429
    let messageId = "";
    for (let i = 0; i < 3; i++) {
      const res = await h.request({
        method: "POST",
        path: "/api/v1/contact-messages",
        body: {
          name: "<b>Reader</b>",
          email: contactEmail,
          subject: "Help",
          message: `Message number ${i + 1} with enough length`,
        },
      });
      assert.equal(res.status, 201, JSON.stringify(res.body));
      messageId = res.body.data.id;
    }
    const rateLimited = await h.request({
      method: "POST",
      path: "/api/v1/contact-messages",
      body: { email: contactEmail, message: "Fourth message should 429" },
    });
    assert.equal(rateLimited.status, 429);

    // Non-admin reader & fake admin-token denied on admin endpoints
    for (const bad of [
      { token: "admin-token", expected: 401 },
      { token: reader.accessToken, expected: 403 },
    ]) {
      assert.equal(
        (
          await h.request({
            method: "GET",
            path: "/api/v1/admin/contact-messages",
            token: bad.token,
          })
        ).status,
        bad.expected,
      );
      assert.equal(
        (
          await h.request({
            method: "GET",
            path: "/api/v1/admin/feedback",
            token: bad.token,
          })
        ).status,
        bad.expected,
      );
    }

    // Admin lists and reviews contact message with version check
    const adminList = await h.request({
      method: "GET",
      path: `/api/v1/admin/contact-messages?q=${encodeURIComponent(contactEmail)}`,
      token: admin.accessToken,
    });
    assert.equal(adminList.status, 200);
    assert.equal(adminList.body.data.length, 3);
    assert.ok(adminList.body.meta.stats.new >= 3);

    const patchMsg = await h.request({
      method: "PATCH",
      path: `/api/v1/admin/contact-messages/${messageId}`,
      token: admin.accessToken,
      body: { status: "resolved", note: "Handled", expectedVersion: 1 },
    });
    assert.equal(patchMsg.status, 200);
    assert.equal(patchMsg.body.data.version, 2);
    assert.equal(patchMsg.body.data.status, "resolved");

    const staleMsg = await h.request({
      method: "PATCH",
      path: `/api/v1/admin/contact-messages/${messageId}`,
      token: admin.accessToken,
      body: { status: "dismissed", note: "Stale", expectedVersion: 1 },
    });
    assert.equal(staleMsg.status, 409);

    // Admin feedback lists root board posts (missing review starts at version 0)
    const fbTag = randomUUID().slice(0, 8);
    const fbPostId = randomUUID();
    const now = new Date();
    await h.db.post.create({
      data: {
        id: fbPostId,
        authorId: reader.userId,
        kind: "comment",
        targetType: "board",
        targetId: randomUUID(),
        scope: "board:feedback",
        title: `Search is slow ${fbTag}`,
        body: `Please optimize search ${fbTag}`,
        createdAt: now,
        updatedAt: now,
      },
    });

    const fbList = await h.request({
      method: "GET",
      path: `/api/v1/admin/feedback?q=${fbTag}`,
      token: admin.accessToken,
    });
    assert.equal(fbList.status, 200);
    assert.equal(fbList.body.data.length, 1);
    assert.equal(fbList.body.data[0].version, 0);

    const fbPatch = await h.request({
      method: "PATCH",
      path: `/api/v1/admin/feedback/${fbPostId}`,
      token: admin.accessToken,
      body: { status: "in_progress", note: "Investigating", expectedVersion: 0 },
    });
    assert.equal(fbPatch.status, 200);
    assert.equal(fbPatch.body.data.version, 1);
    assert.equal(fbPatch.body.data.status, "in_progress");

    const fbStale = await h.request({
      method: "PATCH",
      path: `/api/v1/admin/feedback/${fbPostId}`,
      token: admin.accessToken,
      body: { status: "resolved", note: "Stale", expectedVersion: 0 },
    });
    assert.equal(fbStale.status, 409);
  } finally {
    await h.close();
  }
});
