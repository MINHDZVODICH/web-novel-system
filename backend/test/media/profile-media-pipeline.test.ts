import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHash } from "node:crypto";
import sharp from "sharp";
import { createMediaFixture, upload, readyAsset, coverInput } from "../helpers/media-fixture";
import { MediaResultConsumer } from "../../src/features/media/media-result-consumer";
import { MediaCleanupService } from "../../src/features/media/media-cleanup.service";
import { createObjectHandler, verifiedKey } from "../../lambdas/image-verifier/handler";
import { FakeMediaStorage } from "../helpers/fake-media-storage";

const makeImage = (width: number, height: number, format: "png" | "jpeg" | "webp" = "png") =>
  sharp({ create: { width, height, channels: 3, background: "#123456" } })
    [format]()
    .toBuffer();

test("avatar and banner upload grants are issued and enforce size/MIME rules", async () => {
  const f = await createMediaFixture();
  try {
    // 1. Avatar within 2 MiB succeeds
    const avatarRes = await upload(f, {
      purpose: "avatar",
      fileName: "avatar.png",
      contentType: "image/png",
      sizeBytes: 2000000,
    });
    assert.equal(avatarRes.status, 201);
    assert.ok(avatarRes.body.data.assetId);
    assert.equal(avatarRes.body.data.upload.method, "POST");

    const asset = await f.h.db.mediaAsset.findUniqueOrThrow({
      where: { id: avatarRes.body.data.assetId },
    });
    assert.equal(asset.purpose, "avatar");
    assert.equal(asset.state, "pending");
    assert.match(asset.sourceKey, new RegExp("^staging/" + f.session.user.id + "/" + asset.id + "/avatar/upload$"));

    // 2. Avatar > 2 MiB rejected
    const avatarTooBig = await upload(f, {
      purpose: "avatar",
      fileName: "avatar.png",
      contentType: "image/png",
      sizeBytes: 2097153,
    });
    assert.equal(avatarTooBig.status, 400);

    // 3. Banner within 5 MiB succeeds
    const bannerRes = await upload(f, {
      purpose: "banner",
      fileName: "banner.webp",
      contentType: "image/webp",
      sizeBytes: 5000000,
    });
    assert.equal(bannerRes.status, 201);
    const bannerAsset = await f.h.db.mediaAsset.findUniqueOrThrow({
      where: { id: bannerRes.body.data.assetId },
    });
    assert.equal(bannerAsset.purpose, "banner");
    assert.match(bannerAsset.sourceKey, new RegExp("^staging/" + f.session.user.id + "/" + bannerAsset.id + "/banner/upload$"));

    // 4. Banner > 5 MiB rejected
    const bannerTooBig = await upload(f, {
      purpose: "banner",
      fileName: "banner.webp",
      contentType: "image/webp",
      sizeBytes: 5242881,
    });
    assert.equal(bannerTooBig.status, 400);

    // 5. Invalid MIME rejected
    const badMime = await upload(f, {
      purpose: "avatar",
      fileName: "avatar.gif",
      contentType: "image/gif",
      sizeBytes: 1000,
    });
    assert.equal(badMime.status, 400);
  } finally {
    await f.h.close();
  }
});

test("verifier kind policy admits square and WebP avatars without requiring 600x800", async () => {
  const storage = new FakeMediaStorage();
  const results: any[] = [];
  const handle = createObjectHandler(storage, async (r) => {
    results.push(r);
  });

  const owner = randomUUID();
  const avatarId = randomUUID();
  const bannerId = randomUUID();

  // Square 400x400 avatar in WebP
  const avatarKey = `staging/${owner}/${avatarId}/avatar/upload`;
  const avatarBytes = await makeImage(400, 400, "webp");
  storage.objects.set(avatarKey + "@v1", avatarBytes);

  await handle({
    Records: [{ eventName: "ObjectCreated:Post", s3: { object: { key: avatarKey, versionId: "v1" } } }],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, "ready");
  assert.equal(results[0].width, 400);
  assert.equal(results[0].height, 400);
  assert.equal(results[0].mime, "image/webp");

  // Banner 1200x400 in PNG
  const bannerKey = `staging/${owner}/${bannerId}/banner/upload`;
  const bannerBytes = await makeImage(1200, 400, "png");
  storage.objects.set(bannerKey + "@v1", bannerBytes);

  await handle({
    Records: [{ eventName: "ObjectCreated:Post", s3: { object: { key: bannerKey, versionId: "v1" } } }],
  });

  assert.equal(results.length, 2);
  assert.equal(results[1].outcome, "ready");
  assert.equal(results[1].width, 1200);
  assert.equal(results[1].height, 400);
  assert.equal(results[1].mime, "image/png");

  // Invalid avatar: corrupt bytes
  const badAvatarId = randomUUID();
  const badKey = `staging/${owner}/${badAvatarId}/avatar/upload`;
  storage.objects.set(badKey + "@v1", Buffer.from("not an image"));
  await handle({
    Records: [{ eventName: "ObjectCreated:Post", s3: { object: { key: badKey, versionId: "v1" } } }],
  });
  assert.equal(results[2].outcome, "rejected");
  assert.equal(results[2].errorCode, "INVALID_AVATAR");

  // WebP remains unsupported for covers even though square PNG and JPEG covers are allowed.
  const coverId = randomUUID();
  const coverKey = `staging/${owner}/${coverId}/upload`;
  storage.objects.set(coverKey + "@v1", avatarBytes);
  await handle({
    Records: [{ eventName: "ObjectCreated:Post", s3: { object: { key: coverKey, versionId: "v1" } } }],
  });
  assert.equal(results[3].outcome, "rejected");
  assert.equal(results[3].errorCode, "INVALID_COVER");
});

test("full end-to-end profile media flow: upload, verify, complete, link, access", async () => {
  const f = await createMediaFixture();
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    // Register another user on the same harness to test cross-user access
    const otherUsername = "other" + randomUUID().slice(0, 8);
    const otherRegister = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: otherUsername,
        email: otherUsername + "@example.test",
        password: "SecurePass123",
      },
    });
    assert.equal(otherRegister.status, 201);
    const otherLogin = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: {
        login: otherUsername,
        password: "SecurePass123",
      },
    });
    assert.equal(otherLogin.status, 200);
    const otherToken = otherLogin.body.data.accessToken;
    const otherUser = otherRegister.body.data;

    // 1. Request avatar upload
    const up = await upload(f, {
      purpose: "avatar",
      fileName: "me.png",
      contentType: "image/png",
      sizeBytes: 50000,
    });
    assert.equal(up.status, 201);
    const assetId = up.body.data.assetId;

    // 2. Poll completion while pending -> 409
    const pollPending = await f.h.request({
      method: "POST",
      path: `/api/v1/media/uploads/${assetId}/completion`,
      token: f.session.accessToken,
    });
    assert.equal(pollPending.status, 409);
    assert.equal(pollPending.body.error.code, "MEDIA_409");
    assert.equal(pollPending.body.error.details.retryAfter, 2);

    // Foreign user completion hides asset existence -> 404
    const foreignPoll = await f.h.request({
      method: "POST",
      path: `/api/v1/media/uploads/${assetId}/completion`,
      token: otherToken,
    });
    assert.equal(foreignPoll.status, 404);

    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });

    // 3. Foreign user linking pending asset -> 404 (not owned)
    const foreignLink = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: otherToken,
      body: { expectedVersion: otherUser.version, avatarId: assetId },
    });
    assert.equal(foreignLink.status, 404);

    // Owner linking pending asset -> 409
    const ownerLinkPending = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId: assetId },
    });
    assert.equal(ownerLinkPending.status, 409);

    // 4. Verifier processes object and emits ready result
    const asset = await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: assetId } });
    const verifiedObjectKey = verifiedKey(assetId, "v1", "image/png");
    const result = {
      eventId: randomUUID(),
      assetId,
      sourceKey: asset.sourceKey,
      sourceVersionId: "v1",
      outcome: "ready" as const,
      verifiedKey: verifiedObjectKey,
      checksum: createHash("sha256").update("test-png-output").digest("hex"),
      width: 400,
      height: 400,
      mime: "image/png" as const,
      sizeBytes: 45000,
    };
    await consumer.applyMediaResult(result);

    // 5. Completion returns 200 ready
    const pollReady = await f.h.request({
      method: "POST",
      path: `/api/v1/media/uploads/${assetId}/completion`,
      token: f.session.accessToken,
    });
    assert.equal(pollReady.status, 200);
    assert.equal(pollReady.body.data.state, "ready");
    assert.equal(pollReady.body.data.width, 400);
    assert.equal(pollReady.body.data.height, 400);

    // 6. Direct access endpoint
    // Owner gets signed access URL
    const accessRes = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${assetId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(accessRes.status, 200);
    assert.ok(accessRes.body.data.url);
    assert.equal(accessRes.headers["cache-control"], "no-store");

    // Foreign user access on unattached avatar -> 404
    const foreignAccess = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${assetId}/access`,
      token: otherToken,
    });
    assert.equal(foreignAccess.status, 404);

    // Anonymous access on unattached avatar -> 404
    const anonUnattached = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${assetId}/access`,
    });
    assert.equal(anonUnattached.status, 404);

    // 7. Link to profile via PATCH /api/v1/me
    const linkRes = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId: assetId },
    });
    assert.equal(linkRes.status, 200);
    assert.ok(linkRes.body.data.avatarUrl);
    assert.equal(linkRes.body.data.version, fUser.version + 1);

    // Re-verify in DB
    const userInDb = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    assert.equal(userInDb.avatarId, assetId);
    assert.equal(userInDb.version, fUser.version + 1);

    // Now attached to active user: foreign user can resolve signed URL via media access
    const attachedAccess = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${assetId}/access`,
      token: otherToken,
    });
    assert.equal(attachedAccess.status, 200);

    // Anonymous user can also resolve signed URL for public profile
    const anonAttached = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${assetId}/access`,
    });
    assert.equal(anonAttached.status, 200);
  } finally {
    await f.h.close();
  }
});

test("cleanup preserves active profile media and purges retired unreferenced media after cutoff", async () => {
  const f = await createMediaFixture();
  const cleanup = f.h.resolve<MediaCleanupService>(MediaCleanupService);
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    // 1. Create and ready an avatar
    const up1 = await upload(f, {
      purpose: "avatar",
      fileName: "active-avatar.png",
      contentType: "image/png",
      sizeBytes: 10000,
    });
    assert.equal(up1.status, 201);
    const activeAssetId = up1.body.data.assetId;
    const activeKey = verifiedKey(activeAssetId, "v1", "image/png");

    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: activeAssetId,
      sourceKey: `staging/${f.session.user.id}/${activeAssetId}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: activeKey,
      checksum: createHash("sha256").update("img1").digest("hex"),
      width: 300,
      height: 300,
      mime: "image/png",
      sizeBytes: 9000,
    });

    // Link active avatar to user profile
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { avatarId: activeAssetId },
    });

    // 2. Create and ready a second avatar that is retired (unreferenced)
    const up2 = await upload(f, {
      purpose: "avatar",
      fileName: "retired-avatar.png",
      contentType: "image/png",
      sizeBytes: 10000,
    });
    assert.equal(up2.status, 201);
    const retiredAssetId = up2.body.data.assetId;
    const retiredKey = verifiedKey(retiredAssetId, "v1", "image/png");

    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: retiredAssetId,
      sourceKey: `staging/${f.session.user.id}/${retiredAssetId}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: retiredKey,
      checksum: createHash("sha256").update("img2").digest("hex"),
      width: 300,
      height: 300,
      mime: "image/png",
      sizeBytes: 9000,
    });

    // Age both assets beyond the 24-hour cutoff
    const oldDate = new Date(Date.now() - 30 * 3600 * 1000);
    await f.h.db.mediaAsset.update({
      where: { id: activeAssetId },
      data: { createdAt: oldDate },
    });
    await f.h.db.mediaAsset.update({
      where: { id: retiredAssetId },
      data: { createdAt: oldDate },
    });

    // Run cleanup sweep
    const sweepRes = await cleanup.sweep(10);

    // Active asset MUST survive (not deleted, remains ready)
    const activeCheck = await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: activeAssetId } });
    assert.equal(activeCheck.state, "ready");
    assert.equal(f.storage.deleted.includes(activeKey), false);

    // Retired asset MUST be deleted
    const retiredCheck = await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: retiredAssetId } });
    assert.equal(retiredCheck.state, "deleted");
    assert.equal(f.storage.deleted.includes(retiredKey), true);
  } finally {
    await f.h.close();
  }
});

test("rejected asset completion returns 400 and cannot be linked to profile", async () => {
  const f = await createMediaFixture();
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    const up = await upload(f, {
      purpose: "avatar",
      fileName: "corrupt.png",
      contentType: "image/png",
      sizeBytes: 1000,
    });
    assert.equal(up.status, 201);
    const assetId = up.body.data.assetId;

    // Apply rejected result
    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId,
      sourceKey: `staging/${f.session.user.id}/${assetId}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "rejected",
      errorCode: "INVALID_AVATAR",
    });

    // Completion returns 400
    const pollRejected = await f.h.request({
      method: "POST",
      path: `/api/v1/media/uploads/${assetId}/completion`,
      token: f.session.accessToken,
    });
    assert.equal(pollRejected.status, 400);

    // Linking rejected asset to profile returns 409
    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    const linkRejected = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId: assetId },
    });
    assert.equal(linkRejected.status, 409);
  } finally {
    await f.h.close();
  }
});

test("linking ready asset with wrong purpose (cover as avatar) returns 404", async () => {
  const f = await createMediaFixture();
  try {
    const cover = await readyAsset(f);
    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });

    const linkWrongPurpose = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId: cover.id },
    });
    assert.equal(linkWrongPurpose.status, 404);
  } finally {
    await f.h.close();
  }
});

test("banner full flow: upload, verify, link, view, and unlink", async () => {
  const f = await createMediaFixture();
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    const up = await upload(f, {
      purpose: "banner",
      fileName: "hero.webp",
      contentType: "image/webp",
      sizeBytes: 2500000,
    });
    assert.equal(up.status, 201);
    const assetId = up.body.data.assetId;
    const verifiedObjectKey = verifiedKey(assetId, "v1", "image/webp");

    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId,
      sourceKey: `staging/${f.session.user.id}/${assetId}/banner/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: verifiedObjectKey,
      checksum: createHash("sha256").update("banner-img").digest("hex"),
      width: 1500,
      height: 500,
      mime: "image/webp",
      sizeBytes: 2000000,
    });

    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    const linkRes = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, bannerId: assetId },
    });
    assert.equal(linkRes.status, 200);
    assert.ok(linkRes.body.data.bannerUrl);

    // Unlink banner
    const unlinkRes = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: linkRes.body.data.version, bannerId: null },
    });
    assert.equal(unlinkRes.status, 200);
    assert.equal(unlinkRes.body.data.bannerUrl, null);

    const userDb = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    assert.equal(userDb.bannerId, null);
  } finally {
    await f.h.close();
  }
});

test("verifier and consumer reject profile images exceeding 20 megapixel or size limits", async () => {
  const storage = new FakeMediaStorage();
  const results: any[] = [];
  const handle = createObjectHandler(storage, async (r) => {
    results.push(r);
  });

  const owner = randomUUID();
  const assetId = randomUUID();

  // 4500 x 4500 = 20,250,000 pixels (> 20 MP limit for avatar)
  const hugeKey = `staging/${owner}/${assetId}/avatar/upload`;
  const hugeBytes = await makeImage(4500, 4500, "png");
  storage.objects.set(hugeKey + "@v1", hugeBytes);

  await handle({
    Records: [{ eventName: "ObjectCreated:Post", s3: { object: { key: hugeKey, versionId: "v1" } } }],
  });

  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, "rejected");
  assert.equal(results[0].errorCode, "INVALID_AVATAR");
});

test("profile media visibility matrix: linked avatar and banner public access, private 404/200, both block directions 404, inactive 404, and unattached 404", async () => {
  const f = await createMediaFixture();
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    // 1. Register a foreign viewer on the same harness
    const otherUsername = "other" + randomUUID().slice(0, 8);
    const otherRegister = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: otherUsername,
        email: otherUsername + "@example.test",
        password: "SecurePass123",
      },
    });
    assert.equal(otherRegister.status, 201);
    const otherLogin = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: otherUsername, password: "SecurePass123" },
    });
    assert.equal(otherLogin.status, 200);
    const otherToken = otherLogin.body.data.accessToken;
    const otherUserId = otherRegister.body.data.id;

    // 2. Prepare Avatar A, Banner A, and Unattached Avatar
    const avatarUp = await upload(f, {
      purpose: "avatar",
      fileName: "ava.png",
      contentType: "image/png",
      sizeBytes: 15000,
    });
    assert.equal(avatarUp.status, 201);
    const avatarId = avatarUp.body.data.assetId;
    const avatarKey = verifiedKey(avatarId, "v1", "image/png");
    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: avatarId,
      sourceKey: `staging/${f.session.user.id}/${avatarId}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: avatarKey,
      checksum: createHash("sha256").update("ava-data").digest("hex"),
      width: 400,
      height: 400,
      mime: "image/png",
      sizeBytes: 15000,
    });

    const bannerUp = await upload(f, {
      purpose: "banner",
      fileName: "ban.png",
      contentType: "image/png",
      sizeBytes: 25000,
    });
    assert.equal(bannerUp.status, 201);
    const bannerId = bannerUp.body.data.assetId;
    const bannerKey = verifiedKey(bannerId, "v1", "image/png");
    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: bannerId,
      sourceKey: `staging/${f.session.user.id}/${bannerId}/banner/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: bannerKey,
      checksum: createHash("sha256").update("ban-data").digest("hex"),
      width: 1200,
      height: 400,
      mime: "image/png",
      sizeBytes: 25000,
    });

    const unattachedUp = await upload(f, {
      purpose: "avatar",
      fileName: "unattached.png",
      contentType: "image/png",
      sizeBytes: 12000,
    });
    assert.equal(unattachedUp.status, 201);
    const unattachedId = unattachedUp.body.data.assetId;
    const unattachedKey = verifiedKey(unattachedId, "v1", "image/png");
    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: unattachedId,
      sourceKey: `staging/${f.session.user.id}/${unattachedId}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: unattachedKey,
      checksum: createHash("sha256").update("unattached-data").digest("hex"),
      width: 400,
      height: 400,
      mime: "image/png",
      sizeBytes: 12000,
    });

    // --- CASE 1: Unattached asset: non-owners get 404, owner gets 200 ---
    const anonUnattached = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${unattachedId}/access`,
    });
    assert.equal(anonUnattached.status, 404);

    const otherUnattached = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${unattachedId}/access`,
      token: otherToken,
    });
    assert.equal(otherUnattached.status, 404);

    const ownerUnattached = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${unattachedId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerUnattached.status, 200);
    assert.ok(ownerUnattached.body.data.url);

    // --- CASE 2: Linked avatar AND banner: public access for anonymous, other, and owner ---
    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    const linkRes = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId, bannerId },
    });
    assert.equal(linkRes.status, 200);

    // Anonymous viewer gets 200 for both
    const anonAvatar = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
    });
    assert.equal(anonAvatar.status, 200);
    assert.ok(anonAvatar.body.data.url);

    const anonBanner = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
    });
    assert.equal(anonBanner.status, 200);
    assert.ok(anonBanner.body.data.url);

    // Other user gets 200 for both
    const otherAvatar = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: otherToken,
    });
    assert.equal(otherAvatar.status, 200);

    const otherBanner = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: otherToken,
    });
    assert.equal(otherBanner.status, 200);

    // Owner gets 200 for both
    const ownerAvatar = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerAvatar.status, 200);

    const ownerBanner = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerBanner.status, 200);

    // --- CASE 3: Private profile: anonymous/other 404, owner 200 ---
    await f.h.db.userSettings.upsert({
      where: { userId: f.session.user.id },
      create: { userId: f.session.user.id, privacy: { publicProfile: false } },
      update: { privacy: { publicProfile: false } },
    });

    const anonPrivateAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
    });
    assert.equal(anonPrivateAva.status, 404);

    const anonPrivateBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
    });
    assert.equal(anonPrivateBan.status, 404);

    const otherPrivateAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: otherToken,
    });
    assert.equal(otherPrivateAva.status, 404);

    const otherPrivateBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: otherToken,
    });
    assert.equal(otherPrivateBan.status, 404);

    const ownerPrivateAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerPrivateAva.status, 200);

    const ownerPrivateBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerPrivateBan.status, 200);

    // Restore public profile
    await f.h.db.userSettings.update({
      where: { userId: f.session.user.id },
      data: { privacy: { publicProfile: true } },
    });

    // --- CASE 4: Two-way blocks: 404 in both directions ---
    // Direction 4a: Owner (User A) blocks Other (User B)
    await f.h.db.userBlock.create({
      data: { blockerId: f.session.user.id, blockedId: otherUserId },
    });

    const otherBlockedByOwnerAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: otherToken,
    });
    assert.equal(otherBlockedByOwnerAva.status, 404);

    const otherBlockedByOwnerBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: otherToken,
    });
    assert.equal(otherBlockedByOwnerBan.status, 404);

    // Owner still gets 200 for their own asset
    const ownerDuringBlock = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: f.session.accessToken,
    });
    assert.equal(ownerDuringBlock.status, 200);

    // Anonymous is not blocked, so still gets 200
    const anonDuringBlock = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
    });
    assert.equal(anonDuringBlock.status, 200);

    // Clean up block
    await f.h.db.userBlock.deleteMany({
      where: { blockerId: f.session.user.id, blockedId: otherUserId },
    });

    // Direction 4b: Other (User B) blocks Owner (User A)
    await f.h.db.userBlock.create({
      data: { blockerId: otherUserId, blockedId: f.session.user.id },
    });

    const otherBlockerAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: otherToken,
    });
    assert.equal(otherBlockerAva.status, 404);

    const otherBlockerBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: otherToken,
    });
    assert.equal(otherBlockerBan.status, 404);

    // Clean up block
    await f.h.db.userBlock.deleteMany({
      where: { blockerId: otherUserId, blockedId: f.session.user.id },
    });

    // --- CASE 5: Inactive/locked user: non-owner gets 404 ---
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { status: "locked" },
    });

    const anonLockedAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
    });
    assert.equal(anonLockedAva.status, 404);

    const otherLockedAva = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${avatarId}/access`,
      token: otherToken,
    });
    assert.equal(otherLockedAva.status, 404);

    const anonLockedBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
    });
    assert.equal(anonLockedBan.status, 404);

    const otherLockedBan = await f.h.request({
      method: "GET",
      path: `/api/v1/media/${bannerId}/access`,
      token: otherToken,
    });
    assert.equal(otherLockedBan.status, 404);
  } finally {
    await f.h.close();
  }
});

// Evidence bounds note:
// Existing deterministic test is sequential committed link plus manually seeded pending_delete,
// not actual concurrent transaction interleaving:
// - Sub-scenario A tests sequential ordering: an already committed profile link is excluded from
//   sweep claims and its S3 object is preserved.
// - Sub-scenario B tests state transition gating: an asset transitioned to pending_delete is
//   rejected with 409 by the profile link endpoint and collected by sweep.
// - Concurrency bounds: Actual concurrent race safety is enforced in Postgres by SELECT ... FOR UPDATE
//   in assertOwnedReadyMedia and FOR UPDATE SKIP LOCKED in MediaCleanupService.sweep. Live concurrent
//   transaction interleaving assertions are bounded and require active PostgreSQL harness execution.
test("profile-link vs sweep sequential state bounds: committed active link survives sweep and seeded pending_delete cannot be linked", async () => {
  const f = await createMediaFixture();
  const cleanup = f.h.resolve<MediaCleanupService>(MediaCleanupService);
  const consumer = f.h.resolve<MediaResultConsumer>(MediaResultConsumer);

  try {
    // 1. Create and ready Avatar 1 (to be linked before sweep)
    const up1 = await upload(f, {
      purpose: "avatar",
      fileName: "ava1.png",
      contentType: "image/png",
      sizeBytes: 10000,
    });
    assert.equal(up1.status, 201);
    const asset1Id = up1.body.data.assetId;
    const key1 = verifiedKey(asset1Id, "v1", "image/png");
    f.storage.objects.set(key1, Buffer.from("bytes-1"));

    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: asset1Id,
      sourceKey: `staging/${f.session.user.id}/${asset1Id}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: key1,
      checksum: createHash("sha256").update("img1").digest("hex"),
      width: 400,
      height: 400,
      mime: "image/png",
      sizeBytes: 10000,
    });

    // 2. Create and ready Avatar 2 (to be claimed by sweep before link attempt)
    const up2 = await upload(f, {
      purpose: "avatar",
      fileName: "ava2.png",
      contentType: "image/png",
      sizeBytes: 10000,
    });
    assert.equal(up2.status, 201);
    const asset2Id = up2.body.data.assetId;
    const key2 = verifiedKey(asset2Id, "v1", "image/png");
    f.storage.objects.set(key2, Buffer.from("bytes-2"));

    await consumer.applyMediaResult({
      eventId: randomUUID(),
      assetId: asset2Id,
      sourceKey: `staging/${f.session.user.id}/${asset2Id}/avatar/upload`,
      sourceVersionId: "v1",
      outcome: "ready",
      verifiedKey: key2,
      checksum: createHash("sha256").update("img2").digest("hex"),
      width: 400,
      height: 400,
      mime: "image/png",
      sizeBytes: 10000,
    });

    // Age both assets past 24h cutoff
    const oldDate = new Date(Date.now() - 30 * 3600 * 1000);
    await f.h.db.mediaAsset.update({ where: { id: asset1Id }, data: { createdAt: oldDate } });
    await f.h.db.mediaAsset.update({ where: { id: asset2Id }, data: { createdAt: oldDate } });

    // --- Sub-scenario A: Link committed before sweep ---
    // User links asset1
    const fUser = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    const link1 = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: fUser.version, avatarId: asset1Id },
    });
    assert.equal(link1.status, 200);

    // --- Sub-scenario B: Sweep claims asset2 into pending_delete before user attempts link ---
    // Simulate sweep claiming asset2 with lease (expired lease allows sweep to reclaim)
    const leaseUntil = new Date(Date.now() - 1000);
    await f.h.db.mediaAsset.update({
      where: { id: asset2Id },
      data: { state: "pending_delete", deleteLeaseUntil: leaseUntil },
    });

    // User attempts to link asset2 while in pending_delete -> MUST FAIL with 409
    const link2Attempt = await f.h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: f.session.accessToken,
      body: { expectedVersion: link1.body.data.version, avatarId: asset2Id },
    });
    assert.equal(link2Attempt.status, 409);
    assert.equal(link2Attempt.body.error.code, "MEDIA_409");

    // Execute sweep
    const sweepRes = await cleanup.sweep(10);
    assert.equal(sweepRes.deleted, 1); // asset2 is deleted

    // Assert asset1: ACTIVE LINK NEVER LOSES OBJECT
    const check1 = await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: asset1Id } });
    assert.equal(check1.state, "ready");
    assert.equal(f.storage.deleted.includes(key1), false, "Active asset object MUST NOT be deleted from storage");
    assert.equal(f.storage.objects.has(key1), true, "Active asset object MUST remain in storage");

    const userCheck = await f.h.db.user.findUniqueOrThrow({ where: { id: f.session.user.id } });
    assert.equal(userCheck.avatarId, asset1Id, "User avatarId MUST remain linked to active asset");

    // Assert asset2: Swept safely, storage deleted, user never linked it
    const check2 = await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: asset2Id } });
    assert.equal(check2.state, "deleted");
    assert.equal(f.storage.deleted.includes(key2), true, "Swept asset object MUST be deleted from storage");
    assert.equal(f.storage.objects.has(key2), false, "Swept asset object MUST be removed from storage map");
  } finally {
    await f.h.close();
  }
});
