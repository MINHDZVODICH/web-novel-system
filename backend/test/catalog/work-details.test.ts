import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
for (const medium of ["novel", "comic"] as const)
  test(
    medium +
      " details saves metadata atomically without publishing chapter drafts",
    async () => {
      const f = await createPublishedFixture(medium);
      try {
        const w = await f.work(),
          path = `/works/${w.id}`;
        f.clock.advance(1000);
        const r = await f.command("PATCH", path, {
          title: "Revised title",
          synopsis: "A revised synopsis that contains enough characters.",
          warningIds: [f.warning.id],
          expectedVersion: w.version,
        });
        assert.equal(r.status, 200, JSON.stringify(r.body));
        assert.equal(r.body.data.title, "Revised title");
        assert.equal(r.body.data.contentRating, "mature");
        assert.equal(r.body.data.version, w.version + 1);
        assert.equal(r.body.data.slug, w.slug);
        assert.equal(r.body.data.visibility, w.visibility);
        assert.equal(r.body.data.medium, medium);
        assert.equal(r.body.data.type, w.type);
        const published = await f.h.request({
          method: "GET",
          path: `/api/v1/works/${w.id}?contentMode=all`,
        });
        assert.equal(published.status, 200, JSON.stringify(published.body));
        assert.equal(
          (await f.h.request({ method: "GET", path: `/api/v1/works/${w.id}` }))
            .status,
          404,
        );
        assert.equal(published.body.data.title, "Revised title");
        assert.equal(published.headers["cache-control"], "no-store");
        assert.equal(
          (
            await f.h.db.chapter.findUniqueOrThrow({
              where: { id: f.chapter.id },
            })
          ).publishedRevisionId,
          f.chapter.publishedRevisionId,
        );
        const version = r.body.data.version;
        for (const body of [
          { title: "no" },
          { synopsis: "short" },
          { genreIds: [] },
          { genreIds: [randomUUID()] },
          { warningIds: [randomUUID()] },
          { coverId: null },
          { medium: "comic" },
          { type: "manhwa" },
          { tagIds: [] },
          { status: "completed" },
          { visibility: "hidden" },
          { ownerId: randomUUID() },
          { slug: "changed" },
        ])
          assert.equal(
            (
              await f.command("PATCH", path, {
                ...body,
                expectedVersion: version,
              })
            ).status,
            400,
            JSON.stringify(body),
          );
        assert.equal((await f.work()).version, version);
        assert.equal(
          (
            await f.command("PATCH", path, {
              title: "stale title",
              expectedVersion: w.version,
            })
          ).status,
          409,
        );
        const noop = await f.command("PATCH", path, {
          title: "Revised title",
          expectedVersion: version,
        });
        assert.equal(noop.status, 200);
        assert.equal((await f.work()).version, version);
        await f.h.db.work.update({
          where: { id: w.id },
          data: { adminContentRatingFloor: "mature" },
        });
        const clear = await f.command("PATCH", path, {
          warningIds: [],
          declaredContentRating: "safe",
          expectedVersion: version,
        });
        assert.equal(clear.status, 200);
        assert.equal(clear.body.data.contentRating, "mature");
        assert.equal(clear.body.data.genres.length, 1);
        assert.equal(
          (
            await f.command("PATCH", path, {
              expectedVersion: clear.body.data.version,
            })
          ).status,
          400,
        );
        await f.h.db.authorRestriction.create({
          data: { userId: f.session.user.id, kind: "permanent" },
        });
        assert.equal(
          (
            await f.command("PATCH", path, {
              title: "Blocked title",
              expectedVersion: clear.body.data.version,
            })
          ).status,
          403,
        );
      } finally {
        await f.h.close();
      }
    },
  );
