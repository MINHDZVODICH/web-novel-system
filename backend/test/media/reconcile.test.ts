import { test } from "node:test";
import assert from "node:assert/strict";
import { createMediaFixture, upload } from "../helpers/media-fixture";
import { MediaReconcileService } from "../../src/features/media/media-reconcile.service";
test("reconciliation requeues exact staging versions under a job lease without claiming readiness", async () => {
  const f = await createMediaFixture();
  try {
    const r = await upload(f);
    const a = await f.h.db.mediaAsset.update({
      where: { id: r.body.data.assetId },
      // Select this fixture in the bounded sweep on a reused test database.
      data: { createdAt: new Date(-Date.now()) },
    });
    f.storage.objects.set(a.sourceKey + "@source-v1", new Uint8Array([1]));
    const reconcile = f.h.resolve<MediaReconcileService>(MediaReconcileService);
    await reconcile.sweep(100);
    assert.ok(
      f.storage.requeued.some(
        (r) => r.key === a.sourceKey && r.versionId === "source-v1",
      ),
    );
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "pending",
    );
    const n = f.storage.requeued.length;
    await reconcile.sweep(100);
    assert.equal(f.storage.requeued.length, n);
  } finally {
    await f.h.db.jobLease.deleteMany({ where: { name: "media-reconcile" } });
    await f.h.close();
  }
});

test("reconciliation DB predicate excludes local: keys so local rows do not starve real pending rows in mixed batches", async () => {
  const f = await createMediaFixture();
  let localAssetId: string | undefined;
  try {
    // 1. Create a real staging upload
    const r = await upload(f);
    const a = await f.h.db.mediaAsset.update({
      where: { id: r.body.data.assetId },
      data: { createdAt: new Date(Date.now() - 400000) },
    });
    f.storage.objects.set(a.sourceKey + "@source-v1", new Uint8Array([1]));

    // 2. Create an older pending local asset (source_key starts with local:)
    const local = await f.h.db.mediaAsset.create({
      data: {
        id: (await import("node:crypto")).randomUUID(),
        ownerId: a.ownerId,
        purpose: "cover",
        sourceKey: "local:assets/chikari-novels/local-test.webp",
        declaredMime: "image/jpeg",
        declaredSize: 10000,
        state: "pending",
        createdAt: new Date(Date.now() - 600000), // older than the real S3 asset!
      },
    });
    localAssetId = local.id;

    // 3. Sweep with limit = 1!
    // Because local: is excluded in the DB predicate, the real S3 asset is selected and requeued
    const reconcile = f.h.resolve<MediaReconcileService>(MediaReconcileService);
    await reconcile.sweep(1);

    assert.ok(
      f.storage.requeued.some(
        (r) => r.key === a.sourceKey && r.versionId === "source-v1",
      ),
      "Real pending S3 asset must be selected and requeued without being starved by older local rows",
    );
    assert.ok(
      !f.storage.requeued.some((r) => r.key.startsWith("local:")),
      "Local keys must never be requeued",
    );
  } finally {
    if (localAssetId) {
      await f.h.db.mediaAsset.deleteMany({ where: { id: localAssetId } });
    }
    await f.h.db.jobLease.deleteMany({ where: { name: "media-reconcile" } });
    await f.h.close();
  }
});
