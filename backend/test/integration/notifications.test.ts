import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createW3Harness } from "./w3-harness";

test("notifications ownership, read filter, single mark, and batch mark", async () => {
  const h = await createW3Harness();
  try {
    const userA = await h.registerUser("member");
    const userB = await h.registerUser("member");
    const n1 = randomUUID();
    const n2 = randomUUID();

    await h.db.notification.createMany({
      data: [
        {
          id: n1,
          userId: userA.userId,
          type: "reply",
          text: "First reply",
          href: "/posts/1",
        },
        {
          id: n2,
          userId: userA.userId,
          type: "system",
          text: "System update",
          href: "/policies/rules",
        },
      ],
    });

    // Fake bearer denied
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: "/api/v1/me/notifications",
          token: "user-victim",
        })
      ).status,
      401,
    );

    // userB cannot see or mark userA's notifications
    const listB = await h.request({
      method: "GET",
      path: "/api/v1/me/notifications",
      token: userB.accessToken,
    });
    assert.equal(listB.status, 200);
    assert.equal(listB.body.data.length, 0);
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/me/notifications/${n1}`,
          token: userB.accessToken,
          body: { read: true },
        })
      ).status,
      404,
    );

    // userA lists unread and marks n1 read
    const listA = await h.request({
      method: "GET",
      path: "/api/v1/me/notifications?read=false",
      token: userA.accessToken,
    });
    assert.equal(listA.status, 200);
    assert.equal(listA.body.data.length, 2);
    assert.equal(listA.body.meta.unreadCount, 2);

    const markOne = await h.request({
      method: "PATCH",
      path: `/api/v1/me/notifications/${n1}`,
      token: userA.accessToken,
      body: { read: true },
    });
    assert.equal(markOne.status, 200);
    assert.ok(markOne.body.data.readAt);

    // Batch mark all remaining
    const batch = await h.request({
      method: "POST",
      path: "/api/v1/me/notification-read-batches",
      token: userA.accessToken,
      body: { all: true },
    });
    assert.equal(batch.status, 200);
    assert.equal(batch.body.data.updatedCount, 1);

    const after = await h.request({
      method: "GET",
      path: "/api/v1/me/notifications?read=false",
      token: userA.accessToken,
    });
    assert.equal(after.body.data.length, 0);
    assert.equal(after.body.meta.unreadCount, 0);
  } finally {
    await h.close();
  }
});
