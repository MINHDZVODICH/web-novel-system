import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  createMediaFixture,
  readyAsset,
  upload,
} from "../helpers/media-fixture";
import {
  MEDIA_ACCESS,
  type MediaAccess,
} from "../../src/shared/contracts/media";
import { MediaCleanupService } from "../../src/features/media/media-cleanup.service";
async function referenceWork(f: any, a: any) {
  const id = randomUUID();
  await f.h.db.work.create({
    data: {
      id,
      ownerId: f.session.user.id,
      coverId: a.id,
      title: "Media reference test",
      titleKey: "media reference test",
      synopsis: "A media fixture used only for testing reference locks.",
      slug: "media-" + id,
      declaredContentRating: "safe",
      effectiveContentRating: "safe",
    },
  });
  return id;
}
async function fixture() {
  const f = await createMediaFixture();
  return {
    ...f,
    cleanup: f.h.resolve<MediaCleanupService>(MediaCleanupService),
    media: f.h.resolve<MediaAccess>(MEDIA_ACCESS),
  };
}
test("images younger than 24h and pending verification are not collected", async () => {
  const f = await fixture();
  try {
    const a = await readyAsset(f);
    const pending = await upload(f);
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
    assert.equal(
      (
        await f.h.db.mediaAsset.findUniqueOrThrow({
          where: { id: pending.body.data.assetId },
        })
      ).state,
      "pending",
    );
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(f.clock.now().getTime() - 86400001) },
    });
    await f.h.db.mediaReference.create({
      data: { workId: await referenceWork(f, a), assetId: a.id },
    });
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
  } finally {
    await f.h.close();
  }
});
test("attach holding the asset lock prevents concurrent garbage collection", async () => {
  const f = await fixture();
  try {
    const a = await readyAsset(f);
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(f.clock.now().getTime() - 86400001) },
    });
    const referenceId = await referenceWork(f, a);
    let release!: () => void, locked!: () => void;
    const barrier = new Promise<void>((r) => {
        release = r;
      }),
      entered = new Promise<void>((r) => {
        locked = r;
      });
    const attach = f.h.db.$transaction(async (tx) => {
      await f.media.lockReadyCover(tx, f.session.user.id, a.id);
      locked();
      await barrier;
      await f.media.attachCover(tx, referenceId, a.id);
    });
    await entered;
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
    release();
    await attach;
    await f.cleanup.sweep(100);
    assert.ok(!f.storage.deleted.includes(a.verifiedObjectKey!));
  } finally {
    await f.h.close();
  }
});
test("a cleanup claim prevents late attachment and retries failed deletion safely", async () => {
  const f = await fixture();
  try {
    const a = await readyAsset(f);
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(f.clock.now().getTime() - 86400001) },
    });
    f.storage.failDelete = true;
    const claim = await f.cleanup.sweep(100);
    assert.ok(claim.claimed >= 1);
    assert.equal(claim.deleted, 0);
    await assert.rejects(
      f.h.db.$transaction((tx) =>
        f.media.lockReadyCover(tx, f.session.user.id, a.id),
      ),
    );
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "pending_delete",
    );
    f.clock.advance(120001);
    f.storage.failDelete = false;
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "deleted",
    );
  } finally {
    await f.h.close();
  }
});
test("shared covers are retained until their last reference is removed", async () => {
  const f = await fixture();
  try {
    const a = await readyAsset(f),
      one = await referenceWork(f, a),
      two = await referenceWork(f, a);
    await f.h.db.$transaction(async (tx) => {
      await f.media.lockReadyCover(tx, f.session.user.id, a.id);
      await f.media.attachCover(tx, one, a.id);
      await f.media.attachCover(tx, two, a.id);
    });
    await f.h.db.mediaAsset.update({
      where: { id: a.id },
      data: { createdAt: new Date(f.clock.now().getTime() - 86400001) },
    });
    await f.h.db.mediaReference.delete({
      where: { workId_assetId: { workId: one, assetId: a.id } },
    });
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "ready",
    );
    await f.h.db.mediaReference.delete({
      where: { workId_assetId: { workId: two, assetId: a.id } },
    });
    await f.cleanup.sweep(100);
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: a.id } }))
        .state,
      "deleted",
    );
  } finally {
    await f.h.close();
  }
});
