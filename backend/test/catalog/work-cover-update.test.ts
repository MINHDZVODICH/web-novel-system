import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
async function cover(f: Awaited<ReturnType<typeof createPublishedFixture>>) {
  const r = await f.command("POST", "/media/uploads", {
    purpose: "cover",
    fileName: "cover.png",
    contentType: "image/png",
    sizeBytes: 100,
  });
  assert.equal(r.status, 201);
  return f.h.db.mediaAsset.update({
    where: { id: r.body.data.assetId },
    data: {
      state: "ready",
      sourceVersionId: "v1",
      verifiedObjectKey: "verified/" + r.body.data.assetId + "/cover.png",
      checksum: "a".repeat(64),
      width: 600,
      height: 800,
      mime: "image/png",
      sizeBytes: 100,
    },
  });
}
test("cover replacement rolls back with metadata, preserves shared old cover and survives signer failure", async () => {
  const f = await createPublishedFixture();
  const fn = "deny_save_" + randomUUID().replaceAll("-", "");
  try {
    const w = await f.work(),
      newCover = await cover(f),
      path = `/works/${w.id}`;
    await f.h.db.$executeRawUnsafe(
      `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.id='${w.id}'::uuid THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END $$`,
    );
    await f.h.db.$executeRawUnsafe(
      `CREATE TRIGGER ${fn} BEFORE UPDATE ON works FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
    );
    assert.equal(
      (
        await f.command("PATCH", path, {
          coverId: newCover.id,
          title: "Unsaved title",
          expectedVersion: w.version,
        })
      ).status,
      503,
    );
    assert.equal((await f.work()).coverId, w.coverId);
    assert.equal(
      await f.h.db.mediaReference.count({
        where: { workId: w.id, assetId: newCover.id },
      }),
      0,
    );
    assert.equal(
      await f.h.db.mediaReference.count({
        where: { workId: w.id, assetId: w.coverId },
      }),
      1,
    );
    await f.h.db.$executeRawUnsafe(`DROP TRIGGER ${fn} ON works`);
    const shared = await f.create({
      ...f.input,
      title: "Shares previous cover",
    });
    assert.equal(shared.status, 201);
    f.storage.failSign = true;
    const r = await f.command("PATCH", path, {
      coverId: newCover.id,
      expectedVersion: w.version,
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(r.body.data.coverId, newCover.id);
    assert.equal(r.body.data.coverUrl, null);
    assert.equal(
      await f.h.db.mediaReference.count({
        where: { workId: w.id, assetId: w.coverId },
      }),
      0,
    );
    assert.equal(
      await f.h.db.mediaReference.count({
        where: { workId: shared.body.data.id, assetId: w.coverId },
      }),
      1,
    );
  } finally {
    await f.h.db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON works`);
    await f.h.db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    await f.h.close();
  }
});
