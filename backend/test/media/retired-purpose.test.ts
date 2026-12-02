import assert from "node:assert/strict";
import { test } from "node:test";
import { createCatalogFixture } from "../helpers/catalog-fixture";
import { randomUUID } from "node:crypto";

test("Media service rejects retired chapter_page purpose", async (t) => {
  const f = await createCatalogFixture();
  let assetId: string | null = null;
  const initialGrantsCount = f.storage.grants.length;
  
  try {
    // Create an owned novel
    const workRes = await f.create();
    assert.equal(workRes.status, 201);
    const workId = workRes.body.data.id;

    // Insert legacy ready chapter_page asset
    assetId = randomUUID();
    await f.h.db.mediaAsset.create({
      data: {
        id: assetId,
        ownerId: f.session.user.id,
        workId: workId,
        policyVersion: 1,
        purpose: "chapter_page",
        state: "ready",
        sourceKey: `staging/${f.session.user.id}/${assetId}/upload`,
        sourceVersionId: "source-1",
        verifiedObjectKey: `verified/${assetId}/source-1.png`,
        checksum: "a".repeat(64),
        width: 600,
        height: 800,
        mime: "image/webp",
        sizeBytes: 100,
        declaredMime: "image/webp",
        declaredSize: 100,
        createdAt: f.clock.now(),
        readyAt: f.clock.now(),
      },
    });

    const signSpy = t.mock.method(f.storage, "signAccess");
    const signSpyCountAtStart = signSpy.mock.callCount();

    // Test completion (expect 404)
    const completeRes = await f.h.request({
        method: "POST",
        path: `/api/v1/media/uploads/${assetId}/completion`,
        token: f.session.accessToken,
    });
    assert.equal(completeRes.status, 404);

    // Test access (expect 404 for owner)
    const accessRes = await f.h.request({
        method: "GET",
        path: `/api/v1/media/${assetId}/access`,
        token: f.session.accessToken,
    });
    assert.equal(accessRes.status, 404);
    assert.equal(f.storage.grants.length, initialGrantsCount); // No storage grants added for 404

    // Test access (expect 404 for guest)
    const guestRes = await f.h.request({
        method: "GET",
        path: `/api/v1/media/${assetId}/access`,
    });
    assert.equal(guestRes.status, 404);

    // Test access (expect 404 for other user)
    const suffix = randomUUID().slice(0, 8);
    const username = "reader" + suffix;
    const email = suffix + "@example.test";
    const password = "SecurePass123";

    const regRes = await f.h.request({
        method: "POST",
        path: "/api/v1/auth/register",
        body: { username, email, password },
    });
    assert.equal(regRes.status, 201, `Registration failed: ${JSON.stringify(regRes.body)}`);
    const loginRes = await f.h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: { login: username, password },
    });
    assert.equal(loginRes.status, 200, `Login failed: ${JSON.stringify(loginRes.body)}`);
    const otherToken = loginRes.body.data.accessToken;
    assert.ok(otherToken, "Token should be present");

    const otherRes = await f.h.request({
        method: "GET",
        path: `/api/v1/media/${assetId}/access`,
        token: otherToken,
    });
    assert.equal(otherRes.status, 404);
    
    assert.equal(signSpy.mock.callCount(), signSpyCountAtStart);

  } finally {
    try {
        if (assetId) {
            await f.h.db.mediaAsset.deleteMany({
                where: { id: assetId }
            });
        }
    } finally {
        await f.h.close();
    }
  }
});
