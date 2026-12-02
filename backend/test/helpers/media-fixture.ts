import assert from "node:assert/strict";
import { MEDIA_STORAGE } from "../../src/core/storage/media-storage";
import { createSessionFixture } from "./session-fixture";
import { seedTestTerms } from "./author-fixture";
import { FakeMediaStorage } from "./fake-media-storage";
export async function createMediaFixture(
  options: Parameters<typeof createSessionFixture>[0] = {},
) {
  const storage = new FakeMediaStorage();
  const f = await createSessionFixture({
    ...options,
    overrides: [
      { provide: MEDIA_STORAGE, useValue: storage },
      ...(options.overrides || []),
    ],
  });
  try {
    await seedTestTerms(f.h);
    const r = await f.h.request({
      method: "POST",
      path: "/api/v1/me/author-access",
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(r.status, 200);
    return { ...f, storage };
  } catch (e) {
    await f.h.close();
    throw e;
  }
}
export const coverInput = {
  purpose: "cover",
  fileName: "../../cover.png",
  contentType: "image/png",
  sizeBytes: 5242880,
};
export async function upload(
  f: Awaited<ReturnType<typeof createMediaFixture>>,
  input: unknown = coverInput,
) {
  return f.h.request({
    method: "POST",
    path: "/api/v1/media/uploads",
    token: f.session.accessToken,
    body: input,
  });
}
export async function readyAsset(
  f: Awaited<ReturnType<typeof createMediaFixture>>,
) {
  const r = await upload(f);
  assert.equal(r.status, 201);
  return f.h.db.mediaAsset.update({
    where: { id: r.body.data.assetId },
    data: {
      state: "ready",
      sourceVersionId: "source-1",
      verifiedObjectKey: "verified/" + r.body.data.assetId + "/source-1.png",
      checksum: "a".repeat(64),
      width: 600,
      height: 800,
      mime: "image/png",
      sizeBytes: 100,
      readyAt: f.clock.now(),
    },
  });
}
