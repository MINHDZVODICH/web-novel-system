import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { createCatalogFixture } from "../helpers/catalog-fixture";
for (const medium of ["novel", "comic"] as const)
  test(
    medium +
      " permanent delete removes saved data and cannot be resurrected by Create replay",
    async () => {
      const f = await createPublishedFixture(medium);
      try {
        const w = await f.work(),
          receipt = await f.h.db.createReceipt.findFirstOrThrow({
            where: { workId: f.workId },
          }),
          key = randomUUID(),
          body = { confirmationTitle: w.title, expectedVersion: w.version };
        const r = await f.command("DELETE", `/works/${f.workId}`, body, key);
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.deepEqual(r.body.data.deletedIds, [f.workId]);
        assert.equal(
          await f.h.db.work.findUnique({ where: { id: f.workId } }),
          null,
        );
        assert.equal(
          await f.h.db.chapter.count({ where: { workId: f.workId } }),
          0,
        );
        assert.equal(
          await f.h.db.chapterRevision.count({
            where: { chapterId: f.chapter.id },
          }),
          0,
        );
        assert.equal(
          (await f.command("GET", `/works/${f.workId}/manuscript`)).status,
          404,
        );
        assert.deepEqual(
          (await f.command("DELETE", `/works/${f.workId}`, body, key)).body
            .data,
          r.body.data,
        );
        assert.equal(
          (
            await f.command(
              "DELETE",
              `/works/${f.workId}`,
              { ...body, confirmationTitle: "changed" },
              key,
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await f.create(
              {
                ...f.input,
                medium,
                ...(medium === "comic" ? { type: "manga" } : {}),
              },
              receipt.key,
            )
          ).status,
          409,
        );
        assert.equal(
          await f.h.db.mediaAsset.findUnique({ where: { id: f.cover.id } }),
          null,
        );
        assert.ok(
          await f.h.db.workObjectCleanupJob.count({
            where: { key: f.cover.sourceKey },
          }),
        );
      } finally {
        await f.h.close();
      }
    },
  );
test("batch delete is atomic, strict, authorized, and retains a shared cover", async () => {
  const f = await createPublishedFixture(),
    other = await createCatalogFixture();
  try {
    const second = await f.create({ ...f.input, title: "Second story" });
    assert.equal(second.status, 201);
    const w = await f.work(),
      items = [
        {
          workId: f.workId,
          confirmationTitle: w.title,
          expectedVersion: w.version,
        },
        {
          workId: second.body.data.id,
          confirmationTitle: second.body.data.title,
          expectedVersion: 99,
        },
      ];
    assert.equal(
      (await f.command("POST", "/works/deletions", { items })).status,
      409,
    );
    assert.ok(await f.work());
    assert.equal(
      (await f.command("POST", "/works/deletions", { items: [] })).status,
      400,
    );
    assert.equal(
      (
        await f.command("POST", "/works/deletions", {
          items: [items[0], items[0]],
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await f.command("POST", "/works/deletions", {
          items: Array.from({ length: 101 }, () => ({
            ...items[0],
            workId: randomUUID(),
          })),
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await other.h.request({
          method: "DELETE",
          path: `/api/v1/works/${f.workId}`,
          token: other.session.accessToken,
          headers: { "Idempotency-Key": randomUUID() },
          body: { confirmationTitle: w.title, expectedVersion: w.version },
        })
      ).status,
      404,
    );
    const one = await f.command("DELETE", `/works/${f.workId}`, {
      confirmationTitle: w.title,
      expectedVersion: w.version,
    });
    assert.equal(one.status, 200);
    assert.ok(
      await f.h.db.mediaAsset.findUnique({ where: { id: f.cover.id } }),
    );
    assert.equal(
      (
        await f.command("POST", "/works/deletions", {
          items: [
            { ...items[1], expectedVersion: second.body.data.version },
            items[0],
          ],
        })
      ).status,
      404,
    );
    assert.ok(
      await f.h.db.work.findUnique({ where: { id: second.body.data.id } }),
    );
    const third = await f.create({ ...f.input, title: "Third story" });
    const valid = [
      { ...items[1], expectedVersion: second.body.data.version },
      {
        workId: third.body.data.id,
        confirmationTitle: third.body.data.title,
        expectedVersion: third.body.data.version,
      },
    ];
    const done = await f.command("POST", "/works/deletions", { items: valid });
    assert.equal(done.status, 200, JSON.stringify(done.body));
    assert.equal(done.body.data.deletedIds.length, 2);
    assert.equal(
      await f.h.db.mediaAsset.findUnique({ where: { id: f.cover.id } }),
      null,
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("database error during deletion rolls back chapters, references and cleanup jobs", async () => {
  const f = await createPublishedFixture();
  const fn = "deny_delete_" + randomUUID().replaceAll("-", "");
  try {
    const w = await f.work();
    await f.h.db.$executeRawUnsafe(
      `CREATE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.id='${w.id}'::uuid THEN RAISE EXCEPTION 'test failure'; END IF; RETURN OLD; END $$`,
    );
    await f.h.db.$executeRawUnsafe(
      `CREATE TRIGGER ${fn} BEFORE DELETE ON works FOR EACH ROW EXECUTE FUNCTION ${fn}()`,
    );
    const r = await f.command("DELETE", `/works/${w.id}`, {
      confirmationTitle: w.title,
      expectedVersion: w.version,
    });
    assert.equal(r.status, 503);
    assert.ok(await f.work());
    assert.equal(await f.h.db.chapter.count({ where: { workId: w.id } }), 1);
    assert.equal(
      await f.h.db.workObjectCleanupJob.count({
        where: { key: f.cover.sourceKey },
      }),
      0,
    );
  } finally {
    await f.h.db.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON works`);
    await f.h.db.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    await f.h.close();
  }
});
