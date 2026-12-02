import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("same key and normalized payload commit exactly one private draft and audit", async () => {
  const f = await createCatalogFixture();
  try {
    const key = randomUUID();
    const [first, replay] = await Promise.all([
      f.create(f.input, key),
      f.create(
        {
          ...f.input,
          title: "  " + f.input.title + "  ",
          genreIds: [f.genre.id, f.genre.id],
        },
        key,
      ),
    ]);
    assert.equal(first.status, 201);
    assert.equal(replay.status, 201);
    assert.equal(first.body.data.id, replay.body.data.id);
    const a = await f.h.db.work.findUniqueOrThrow({
      where: { id: first.body.data.id },
    });
    assert.deepEqual(
      {
        status: a.status,
        visibility: a.visibility,
        chapterCount: a.chapterCount,
        version: a.version,
        firstPublishedAt: a.firstPublishedAt,
        releaseYear: a.releaseYear,
      },
      {
        status: "draft",
        visibility: "private",
        chapterCount: 0,
        version: 1,
        firstPublishedAt: null,
        releaseYear: null,
      },
    );
    assert.equal(
      await f.h.db.work.count({ where: { ownerId: f.session.user.id } }),
      1,
    );
    assert.equal(
      await f.h.db.workTaxonomy.count({ where: { workId: a.id } }),
      1,
    );
    assert.equal(
      await f.h.db.mediaReference.count({ where: { workId: a.id } }),
      1,
    );
    assert.equal(
      await f.h.db.auditLog.count({
        where: { actorId: f.session.user.id, action: "work.created" },
      }),
      1,
    );
    assert.equal(
      (await f.create({ ...f.input, title: "Different title" }, key)).body.error
        .code,
      "IDEMPOTENCY_409",
    );
    await f.h.db.work.update({
      where: { id: a.id },
      data: { deletedAt: f.clock.now() },
    });
    assert.equal(
      (await f.create(f.input, key)).body.error.code,
      "IDEMPOTENCY_409",
    );
    assert.equal(
      await f.h.db.work.count({ where: { ownerId: f.session.user.id } }),
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("two distinct creates at 49 drafts serialize and allow exactly one", async () => {
  const f = await createCatalogFixture();
  try {
    for (let n = 0; n < 49; n++)
      assert.equal(
        (await f.create({ ...f.input, title: "Existing " + n })).status,
        201,
      );
    const results = await Promise.all([
      f.create({ ...f.input, title: "New one" }),
      f.create({ ...f.input, title: "New two" }),
    ]);
    assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
    assert.equal(
      results.find((r) => r.status === 409)?.body.error.code,
      "QUOTA_409",
    );
    assert.equal(
      await f.h.db.work.count({
        where: { ownerId: f.session.user.id, deletedAt: null, status: "draft" },
      }),
      50,
    );
  } finally {
    await f.h.close();
  }
});
test("title collision only warns; warning floor raises the effective rating", async () => {
  const f = await createCatalogFixture();
  try {
    assert.equal((await f.create()).status, 201);
    const r = await f.create({
      ...f.input,
      title: " THE LAST LANTERN ",
      warningIds: [f.warning.id],
    });
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.meta.warnings, ["DUPLICATE_TITLE"]);
    assert.equal(r.body.data.contentRating, "mature");
    assert.equal(r.body.data.declaredContentRating, "safe");
  } finally {
    await f.h.close();
  }
});
test("unknown taxonomy or foreign cover rolls back all novel creation effects", async () => {
  const f = await createCatalogFixture(),
    other = await createCatalogFixture();
  try {
    for (const body of [
      { ...f.input, genreIds: [randomUUID()] },
      { ...f.input, coverId: other.cover.id },
    ])
      assert.notEqual((await f.create(body)).status, 201);
    assert.equal(
      await f.h.db.work.count({ where: { ownerId: f.session.user.id } }),
      0,
    );
    assert.equal(
      await f.h.db.createReceipt.count({
        where: { actorId: f.session.user.id },
      }),
      0,
    );
    assert.equal(
      (await f.h.db.mediaAsset.findUniqueOrThrow({ where: { id: f.cover.id } }))
        .state,
      "ready",
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("write ban observed after reading the account prevents creation", async () => {
  const f = await createCatalogFixture();
  try {
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me",
          token: f.session.accessToken,
        })
      ).body.data.canCreateWork,
      true,
    );
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    assert.equal((await f.create()).status, 403);
    assert.equal(
      await f.h.db.work.count({ where: { ownerId: f.session.user.id } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});
test("runtime bounds use trimmed UTF16 including surrogate pairs and reject removed fields", async () => {
  const f = await createCatalogFixture();
  try {
    for (const title of ["ab", "x".repeat(101), "😀".repeat(51)])
      assert.equal((await f.create({ ...f.input, title })).status, 400);
    for (const synopsis of ["x".repeat(29), "x".repeat(501)])
      assert.equal((await f.create({ ...f.input, synopsis })).status, 400);
    for (const title of ["abc", "x".repeat(100), "😀".repeat(50)])
      assert.equal(
        (
          await f.create({
            ...f.input,
            title,
            synopsis: " " + "x".repeat(30) + " ",
          })
        ).status,
        201,
      );
    for (const field of [
      "language",
      "mode",
      "owner",
      "visibility",
      "adminContentRatingFloor",
    ])
      assert.equal(
        (await f.create({ ...f.input, [field]: "public" })).status,
        400,
      );
  } finally {
    await f.h.close();
  }
});
test("expired retry receipts cannot recreate a work and signer errors do not undo success", async () => {
  const f = await createCatalogFixture();
  try {
    const key = randomUUID();
    f.storage.failSign = true;
    const created = await f.create(f.input, key);
    assert.equal(created.status, 201);
    assert.equal(created.body.data.coverUrl, null);
    f.clock.advance(86400001);
    const login = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/refresh",
      cookie: f.cookie,
      body: {},
    });
    f.session.accessToken = login.body.data.accessToken;
    const r = await f.create(f.input, key);
    assert.equal(r.status, 409);
    assert.equal(r.body.error.code, "IDEMPOTENCY_409");
  } finally {
    await f.h.close();
  }
});
