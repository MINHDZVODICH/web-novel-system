import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import sharp from "sharp";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { APP_CONFIG, loadConfig } from "../../src/config/env";
import { LocalAssetBridgeMediaStorage } from "../../src/core/storage/local-asset-bridge-storage";
import { MEDIA_RECONCILIATION, MEDIA_STORAGE } from "../../src/core/storage/media-storage";
import { assertTestDatabase } from "../helpers/test-database";

const makeImage = (width: number, height: number, format: "png" | "jpeg" | "webp") =>
  sharp({ create: { width, height, channels: 3, background: "#234567" } })
    [format]()
    .toBuffer();

async function uploadLocalMedia(
  baseUrl: string,
  token: string,
  purpose: "avatar" | "banner",
  fileName: string,
  contentType: "image/png" | "image/jpeg" | "image/webp",
  bytes: Buffer,
) {
  const grantRes = await fetch(`${baseUrl}/api/v1/media/uploads`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      purpose,
      fileName,
      contentType,
      sizeBytes: bytes.length,
    }),
  });
  const grantBody: any = await grantRes.json();
  assert.equal(grantRes.status, 201, JSON.stringify(grantBody));
  const assetId = grantBody.data.assetId as string;
  assert.equal(grantBody.data.upload.url, `/api/v1/media/uploads/${assetId}/local-file`);

  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type: contentType }), fileName);
  const uploadRes = await fetch(`${baseUrl}${grantBody.data.upload.url}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  assert.equal(uploadRes.status, 200, await uploadRes.text());

  const completeRes = await fetch(`${baseUrl}/api/v1/media/uploads/${assetId}/completion`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({}),
  });
  const completeBody: any = await completeRes.json();
  assert.equal(completeRes.status, 200, JSON.stringify(completeBody));
  assert.equal(completeBody.data.state, "ready");
  return assetId;
}

test("Local asset bridge supports avatar and banner upload for regular readers and serves them to outsiders", async () => {
  const url = process.env.TEST_DATABASE_URL;
  assertTestDatabase(url);
  const devConfig = loadConfig({
    ...process.env,
    DATABASE_URL: url,
    NODE_ENV: "development",
    LOCAL_ASSET_BRIDGE: "true",
    S3_MEDIA_BUCKET: "",
    RANKINGS_CURSOR_SECRET:
      process.env.RANKINGS_CURSOR_SECRET ||
      "test-only-rankings-cursor-key-000000000000",
    JWT_SIGNING_KEY:
      process.env.JWT_SIGNING_KEY || randomBytes(32).toString("hex"),
  });
  const bridge = new LocalAssetBridgeMediaStorage(devConfig);
  const h = await createHttpHarness({
    credentialProvider: new FakeCredentialProvider(),
    overrides: [
      { provide: APP_CONFIG, useValue: devConfig },
      { provide: MEDIA_STORAGE, useValue: bridge },
      { provide: MEDIA_RECONCILIATION, useValue: bridge },
    ],
  });
  const uploadedKeys: string[] = [];

  try {
    const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
    const ownerUsername = `ava${suffix}`;
    const otherUsername = `out${suffix}`;
    const password = "SecurePass123";

    const regOwner = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username: ownerUsername, email: `${ownerUsername}@example.test`, password },
    });
    assert.equal(regOwner.status, 201);
    const loginOwner = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: ownerUsername, password },
    });
    assert.equal(loginOwner.status, 200);
    const ownerToken = loginOwner.body.data.accessToken as string;
    const ownerVersion = loginOwner.body.data.user.version as number;

    const regOther = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username: otherUsername, email: `${otherUsername}@example.test`, password },
    });
    assert.equal(regOther.status, 201);
    const loginOther = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: otherUsername, password },
    });
    assert.equal(loginOther.status, 200);
    const otherToken = loginOther.body.data.accessToken as string;

    const avatar1Bytes = await makeImage(256, 256, "webp");
    const bannerBytes = await makeImage(900, 300, "png");
    const avatar1Id = await uploadLocalMedia(
      h.baseUrl,
      ownerToken,
      "avatar",
      "avatar.webp",
      "image/webp",
      avatar1Bytes,
    );
    const bannerId = await uploadLocalMedia(
      h.baseUrl,
      ownerToken,
      "banner",
      "banner.png",
      "image/png",
      bannerBytes,
    );
    const [a1Row, bRow] = await Promise.all([
      h.db.mediaAsset.findUniqueOrThrow({ where: { id: avatar1Id } }),
      h.db.mediaAsset.findUniqueOrThrow({ where: { id: bannerId } }),
    ]);
    if (a1Row.verifiedObjectKey) uploadedKeys.push(a1Row.verifiedObjectKey);
    if (bRow.verifiedObjectKey) uploadedKeys.push(bRow.verifiedObjectKey);

    const patch1 = await h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: ownerToken,
      body: { expectedVersion: ownerVersion, avatarId: avatar1Id, bannerId },
    });
    assert.equal(patch1.status, 200, JSON.stringify(patch1.body));
    assert.ok(patch1.body.data.avatarUrl);
    assert.ok(patch1.body.data.bannerUrl);

    for (const token of [undefined, otherToken]) {
      const profileRes = await h.request({
        method: "GET",
        path: `/api/v1/profiles/${ownerUsername}`,
        token,
      });
      assert.equal(profileRes.status, 200);
      assert.ok(profileRes.body.data.avatarUrl);
      assert.ok(profileRes.body.data.bannerUrl);

      const avatarParsed = new URL(profileRes.body.data.avatarUrl);
      const avatarFetch = await fetch(`${h.baseUrl}${avatarParsed.pathname}${avatarParsed.search}`);
      assert.equal(avatarFetch.status, 200);
      assert.equal(avatarFetch.headers.get("content-type")?.split(";")[0], "image/webp");
      assert.ok((await avatarFetch.arrayBuffer()).byteLength > 0);

      const bannerParsed = new URL(profileRes.body.data.bannerUrl);
      const bannerFetch = await fetch(`${h.baseUrl}${bannerParsed.pathname}${bannerParsed.search}`);
      assert.equal(bannerFetch.status, 200);
      assert.equal(bannerFetch.headers.get("content-type")?.split(";")[0], "image/png");
      assert.ok((await bannerFetch.arrayBuffer()).byteLength > 0);
    }

    const avatar2Bytes = await makeImage(300, 300, "jpeg");
    const avatar2Id = await uploadLocalMedia(
      h.baseUrl,
      ownerToken,
      "avatar",
      "avatar2.jpg",
      "image/jpeg",
      avatar2Bytes,
    );
    const a2Row = await h.db.mediaAsset.findUniqueOrThrow({ where: { id: avatar2Id } });
    if (a2Row.verifiedObjectKey) uploadedKeys.push(a2Row.verifiedObjectKey);

    const patch2 = await h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: ownerToken,
      body: { expectedVersion: patch1.body.data.version, avatarId: avatar2Id },
    });
    assert.equal(patch2.status, 200);

    const updatedGuestProfile = await h.request({
      method: "GET",
      path: `/api/v1/profiles/${ownerUsername}`,
    });
    assert.equal(updatedGuestProfile.status, 200);
    const updatedAvatarParsed = new URL(updatedGuestProfile.body.data.avatarUrl);
    assert.match(updatedAvatarParsed.pathname, new RegExp(`${avatar2Id}\\.jpg$`));
    const updatedAvatarFetch = await fetch(
      `${h.baseUrl}${updatedAvatarParsed.pathname}${updatedAvatarParsed.search}`,
    );
    assert.equal(updatedAvatarFetch.status, 200);
    assert.equal(updatedAvatarFetch.headers.get("content-type")?.split(";")[0], "image/jpeg");

    const patchDelete = await h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: ownerToken,
      body: { expectedVersion: patch2.body.data.version, avatarId: null },
    });
    assert.equal(patchDelete.status, 200);
    assert.equal(patchDelete.body.data.avatarUrl, null);

    const guestAfterDelete = await h.request({
      method: "GET",
      path: `/api/v1/profiles/${ownerUsername}`,
    });
    assert.equal(guestAfterDelete.status, 200);
    assert.equal(guestAfterDelete.body.data.avatarUrl, null);
  } finally {
    await Promise.all(uploadedKeys.map((k) => bridge.deleteVersion(k).catch(() => {})));
    await h.close();
  }
});
