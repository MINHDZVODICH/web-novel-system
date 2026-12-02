import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createMediaFixture, upload } from "../helpers/media-fixture";
import { MediaResultConsumer } from "../../src/features/media/media-result-consumer";
const keyFor = (id: string, v: string) =>
  "verified/" +
  id +
  "/" +
  createHash("sha256").update(v).digest("hex") +
  ".png";
async function fixture() {
  const f = await createMediaFixture();
  const r = await upload(f);
  const a = await f.h.db.mediaAsset.findUniqueOrThrow({
    where: { id: r.body.data.assetId },
  });
  const result = {
    eventId: randomUUID(),
    assetId: a.id,
    sourceKey: a.sourceKey,
    sourceVersionId: "v1",
    outcome: "ready",
    verifiedKey: keyFor(a.id, "v1"),
    checksum: "a".repeat(64),
    width: 64,
    height: 64,
    mime: "image/png",
    sizeBytes: 100,
  };
  return {
    ...f,
    a,
    result,
    consumer: f.h.resolve<MediaResultConsumer>(MediaResultConsumer),
  };
}
test("duplicate and later-version results cannot replace the chosen verified asset", async () => {
  const f = await fixture();
  try {
    await f.consumer.applyMediaResult(f.result);
    await f.consumer.applyMediaResult(f.result);
    await f.consumer.applyMediaResult({
      ...f.result,
      eventId: randomUUID(),
      sourceVersionId: "v2",
      verifiedKey: keyFor(f.a.id, "v2"),
      width: 700,
    });
    const a = await f.h.db.mediaAsset.findUniqueOrThrow({
      where: { id: f.a.id },
    });
    assert.equal(a.sourceVersionId, "v1");
    assert.equal(a.verifiedObjectKey, f.result.verifiedKey);
    assert.equal(a.width, 64);
    assert.equal(
      await f.h.db.mediaReceipt.count({ where: { assetId: a.id } }),
      2,
    );
  } finally {
    await f.h.close();
  }
});
test("wrong key correlation or incomplete ready result never commits or acknowledges", async () => {
  const f = await fixture();
  let ack = 0;
  try {
    await assert.rejects(
      f.consumer.processMessage(
        JSON.stringify({ ...f.result, sourceKey: "staging/wrong" }),
        async () => {
          ack++;
        },
      ),
    );
    await assert.rejects(
      f.consumer.processMessage(
        JSON.stringify({ ...f.result, checksum: undefined }),
        async () => {
          ack++;
        },
      ),
    );
    assert.equal(ack, 0);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: f.a.id } }))
        .state,
      "pending",
    );
    assert.equal(
      await f.h.db.mediaReceipt.count({ where: { assetId: f.a.id } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("queue acknowledgement happens only after the receipt and ready state commit", async () => {
  const f = await fixture();
  try {
    let ack = 0;
    await f.consumer.processMessage(JSON.stringify(f.result), async () => {
      assert.equal(
        (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: f.a.id } }))
          .state,
        "ready",
      );
      assert.equal(
        await f.h.db.mediaReceipt.count({
          where: { eventId: f.result.eventId },
        }),
        1,
      );
      ack++;
    });
    assert.equal(ack, 1);
  } finally {
    await f.h.close();
  }
});

test("discarded versions are collected after retention without deleting an attached cover", async () => {
  const f = await fixture();
  try {
    const stale = {
      ...f.result,
      eventId: randomUUID(),
      sourceVersionId: "discarded-v2",
      verifiedKey: keyFor(f.a.id, "discarded-v2"),
    };
    const storage = f.storage;
    for (const r of [f.result, stale]) {
      storage.objects.set(
        r.sourceKey + "@" + r.sourceVersionId,
        new Uint8Array([1]),
      );
      storage.objects.set(r.verifiedKey, new Uint8Array([2]));
      await f.consumer.applyMediaResult(r);
    }
    const workId = randomUUID();
    await f.h.db.work.create({
      data: {
        id: workId,
        ownerId: f.session.user.id,
        coverId: f.a.id,
        title: "Retained cover",
        titleKey: "retained cover",
        synopsis: "A retained selected cover for cleanup regression testing.",
        slug: workId,
        declaredContentRating: "safe",
        effectiveContentRating: "safe",
      },
    });
    await f.h.db.mediaReference.create({ data: { assetId: f.a.id, workId } });
    const { MediaCleanupService } =
      await import("../../src/features/media/media-cleanup.service");
    const cleanup =
      f.h.resolve<InstanceType<typeof MediaCleanupService>>(
        MediaCleanupService,
      );
    await cleanup.sweep(100);
    assert.ok(storage.objects.has(stale.verifiedKey));
    storage.failDelete = true;
    f.clock.advance(86400001);
    await cleanup.sweep(100);
    assert.ok(storage.objects.has(stale.verifiedKey));
    storage.failDelete = false;
    f.clock.advance(120001);
    await cleanup.sweep(100);
    assert.equal(storage.objects.has(stale.verifiedKey), false);
    assert.equal(
      storage.objects.has(stale.sourceKey + "@" + stale.sourceVersionId),
      false,
    );
    assert.ok(storage.objects.has(f.result.verifiedKey));
    assert.ok(
      storage.objects.has(f.result.sourceKey + "@" + f.result.sourceVersionId),
    );
    // A delayed verifier redelivery may recreate the exact discarded object.
    storage.objects.set(stale.verifiedKey, new Uint8Array([3]));
    await f.consumer.applyMediaResult(stale);
    f.clock.advance(86400001);
    await cleanup.sweep(100);
    assert.equal(storage.objects.has(stale.verifiedKey), false);
    assert.ok(storage.objects.has(f.result.verifiedKey));
  } finally {
    await f.h.close();
  }
});
