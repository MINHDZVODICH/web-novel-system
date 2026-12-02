import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { verifyCover } from "../../lambdas/image-verifier/verify-image";
import { createObjectHandler } from "../../lambdas/image-verifier/handler";
import { FakeMediaStorage } from "../helpers/fake-media-storage";
const image = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: "#abc" } })
    .png()
    .toBuffer();
test("verifier checks actual format and accepts small or square covers", async () => {
  for (const b of [
    Buffer.from("image/png"),
    await sharp({
      create: { width: 600, height: 800, channels: 3, background: "red" },
    })
      .webp()
      .toBuffer(),
  ])
    await assert.rejects(verifyCover(b));
  const good = await verifyCover(await image(64, 64));
  assert.equal(good.width, 64);
  assert.equal(good.height, 64);
  assert.match(good.checksum, /^[a-f0-9]{64}$/);
});
test("cover verification uses byte limits and strips metadata on reencode", async () => {
  const big = await image(8001, 5000);
  assert.ok(big.length <= 5242880);
  assert.equal((await verifyCover(big)).width, 8001);
  await assert.rejects(verifyCover(Buffer.concat([big, Buffer.alloc(5242881)])));
  const input = await sharp(await image(600, 800))
    .withMetadata({ density: 300 })
    .toBuffer();
  const verified = await verifyCover(input);
  const meta = await sharp(verified.bytes).metadata();
  assert.equal(meta.exif, undefined);
  assert.equal(meta.icc, undefined);
});
test("object handler reads the supplied version, not latest, and emits correlated verification", async () => {
  const storage = new FakeMediaStorage(),
    results: any[] = [];
  const owner = "d9770d61-e11b-4c92-8117-f99f1fe30520",
    asset = "3a3c14e7-206b-49f9-8695-a9bcbfe85268",
    key = "staging/" + owner + "/" + asset + "/upload";
  storage.objects.set(key + "@v1", await image(64, 64));
  storage.objects.set(key + "@v2", await image(700, 900));
  const handle = createObjectHandler(storage, async (r) => {
    results.push(r);
  });
  await handle({
    Records: [
      {
        eventName: "ObjectCreated:Post",
        s3: { object: { key, versionId: "v1" } },
      },
    ],
  });
  assert.equal(results[0].sourceVersionId, "v1");
  assert.equal(results[0].width, 64);
  assert.match(results[0].verifiedKey, new RegExp("^verified/" + asset + "/"));
  await assert.rejects(handle({ Records: [{ s3: { object: { key } } }] }));
});
test("object handler fast-rejects retired chapter page uploads without storage reads, Sharp decoding, or verified writes", async (t) => {
  const storage = new FakeMediaStorage(),
    results: any[] = [];
  const owner = "d9770d61-e11b-4c92-8117-f99f1fe30520",
    asset = "3a3c14e7-206b-49f9-8695-a9bcbfe85268",
    key = "staging/" + owner + "/" + asset + "/page-1-5242880-40000000/upload";

  const readSpy = t.mock.method(storage, "readVersion");
  const writeSpy = t.mock.method(storage, "writeVerified");

  const handle = createObjectHandler(storage, async (r) => {
    results.push(r);
  });
  await handle({
    Records: [
      {
        eventName: "ObjectCreated:Post",
        s3: { object: { key, versionId: "v1" } },
      },
    ],
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].outcome, "rejected");
  assert.equal(results[0].errorCode, "RETIRED_PURPOSE");
  assert.equal(results[0].assetId, asset);
  assert.equal(results[0].sourceKey, key);
  assert.equal(results[0].sourceVersionId, "v1");
  assert.equal(readSpy.mock.callCount(), 0, "storage.readVersion must not be called");
  assert.equal(writeSpy.mock.callCount(), 0, "storage.writeVerified must not be called");
});
