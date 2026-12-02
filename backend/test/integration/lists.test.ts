import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createW3Harness } from "./w3-harness";

test("lists CRUD, version conflict, two-user privacy, items, and saved lists", async () => {
  const pub = await createPublishedFixture();
  const h = await createW3Harness();
  try {
    const owner = await h.registerUser("member");
    const other = await h.registerUser("member");

    // Create private list as owner
    const priv = await h.request({
      method: "POST",
      path: "/api/v1/lists",
      token: owner.accessToken,
      body: {
        title: "Owner Private",
        description: "Only for owner",
        isPublic: false,
      },
    });
    assert.equal(priv.status, 201, JSON.stringify(priv.body));
    const listId = priv.body.data.id as string;
    const slug = priv.body.data.slug as string;

    // Guest cannot view private list (401), other user cannot view (403), owner can (200)
    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/lists/${listId}` })).status,
      401,
    );
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: `/api/v1/lists/${listId}`,
          token: other.accessToken,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: `/api/v1/lists/${listId}`,
          token: owner.accessToken,
        })
      ).status,
      200,
    );
    // Private list is excluded from public catalog by slug
    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/catalog/lists/${slug}` })).status,
      404,
    );
    // Other user cannot save private list
    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/saved-lists/${listId}`,
          token: other.accessToken,
        })
      ).status,
      403,
    );

    // Other user cannot mutate owner's list (403)
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/lists/${listId}`,
          token: other.accessToken,
          body: { title: "Hijacked", expectedVersion: 1 },
        })
      ).status,
      403,
    );

    // Owner updates list to public (version 1 -> 2), stale version rejected (409)
    const patchOk = await h.request({
      method: "PATCH",
      path: `/api/v1/lists/${listId}`,
      token: owner.accessToken,
      body: { isPublic: true, expectedVersion: 1 },
    });
    assert.equal(patchOk.status, 200);
    assert.equal(patchOk.body.data.version, 2);

    const patchStale = await h.request({
      method: "PATCH",
      path: `/api/v1/lists/${listId}`,
      token: owner.accessToken,
      body: { title: "Stale", expectedVersion: 1 },
    });
    assert.equal(patchStale.status, 409);

    // Put items on list (version 2 -> 3)
    const putItems = await h.request({
      method: "PUT",
      path: `/api/v1/lists/${listId}/items`,
      token: owner.accessToken,
      body: { workIds: [pub.workId], expectedVersion: 2 },
    });
    assert.equal(putItems.status, 200, JSON.stringify(putItems.body));
    assert.equal(putItems.body.data.itemCount, 1);
    assert.equal(putItems.body.data.version, 3);

    const getItems = await h.request({
      method: "GET",
      path: `/api/v1/lists/${listId}/items`,
    });
    assert.equal(getItems.status, 200);
    assert.equal(getItems.body.data.length, 1);
    assert.equal(getItems.body.data[0].work.id, pub.workId);

    // Owner cannot save own list (400), other user can save/unsave public list
    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/saved-lists/${listId}`,
          token: owner.accessToken,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/saved-lists/${listId}`,
          token: other.accessToken,
        })
      ).status,
      200,
    );
    const saved = await h.request({
      method: "GET",
      path: "/api/v1/me/saved-lists",
      token: other.accessToken,
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.data.length, 1);
    assert.equal(saved.body.data[0].saveCount, 1);

    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/me/saved-lists/${listId}`,
          token: other.accessToken,
        })
      ).status,
      200,
    );

    // Delete list with expectedVersion
    const del = await h.request({
      method: "DELETE",
      path: `/api/v1/lists/${listId}`,
      token: owner.accessToken,
      body: { expectedVersion: 3 },
    });
    assert.equal(del.status, 200);
    assert.equal(
      (await h.request({ method: "GET", path: `/api/v1/lists/${listId}` })).status,
      404,
    );
  } finally {
    await h.close();
    await pub.h.close();
  }
});
