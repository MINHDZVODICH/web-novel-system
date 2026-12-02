import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createCatalogFixture } from "../helpers/catalog-fixture";

test("comic types persist and replay without changing format or duplicating a work", async () => {
  const f = await createCatalogFixture();
  try {
    for (const type of ["manga", "manhwa", "manhua", "comic"]) {
      const input = { ...f.input, medium: "comic", type },
        key = randomUUID();
      const r = await f.create(input, key);
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(r.body.data.medium, "comic");
      assert.equal(r.body.data.type, type);
      const replay = await f.create(input, key);
      assert.equal(replay.body.data.id, r.body.data.id);
      assert.equal(
        (
          await f.create(
            { ...input, type: type === "manga" ? "manhwa" : "manga" },
            key,
          )
        ).status,
        409,
      );
      const row = await f.h.db.work.findUniqueOrThrow({
        where: { id: r.body.data.id },
      });
      assert.equal(row.medium, "comic");
      assert.equal(row.status, "draft");
      assert.equal(row.visibility, "private");
      assert.equal(
        (await f.h.request({ method: "GET", path: "/api/v1/works/" + row.id }))
          .status,
        404,
      );
    }
  } finally {
    await f.h.close();
  }
});
test("novel defaults preserve legacy normalized payload hash and reject mismatched format/type", async () => {
  const f = await createCatalogFixture();
  try {
    const key = randomUUID();
    const r = await f.create(f.input, key);
    assert.equal(r.status, 201);
    const receipt = await f.h.db.createReceipt.findFirstOrThrow({
      where: { key },
    });
    assert.equal(
      receipt.payloadHash,
      createHash("sha256").update(JSON.stringify(f.input)).digest("hex"),
    );
    assert.equal(
      (await f.create({ ...f.input, type: "novel" }, key)).body.data.id,
      r.body.data.id,
    );
    for (const fields of [
      { medium: "novel", type: "manga" },
      { medium: "comic" },
      { medium: "comic", type: "novel" },
      { medium: "comic", type: "invalid" },
    ]) {
      assert.equal((await f.create({ ...f.input, ...fields })).status, 400);
    }
  } finally {
    await f.h.close();
  }
});
test("stored story format is immutable while ordinary metadata can still be updated", async () => {
  const f = await createCatalogFixture();
  try {
    const r = await f.create();
    assert.equal(r.status, 201);
    await assert.rejects(
      f.h.db.work.update({
        where: { id: r.body.data.id },
        data: { medium: "comic", type: "manga" },
      }),
    );
    const row = await f.h.db.work.update({
      where: { id: r.body.data.id },
      data: { title: "Metadata remains editable" },
    });
    assert.equal(row.medium, "novel");
  } finally {
    await f.h.close();
  }
});
