import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createPublishedFixture } from "../helpers/work-actions-fixture";
import { ChapterPublicationWorker } from "../../src/features/chapters/publication-worker";
import { createChapterFixture } from "../helpers/chapter-fixture";
for (const medium of ["novel", "comic"] as const)
  test(
    medium + " status guards schedules and preserves chapter data",
    async () => {
      const f = await createPublishedFixture(medium);
      try {
        const path = `/works/${f.workId}/publication-status`,
          before = await f.work();
        const noop = await f.command("PATCH", path, {
          status: "releasing",
          expectedVersion: before.version,
        });
        assert.equal(noop.status, 200, JSON.stringify(noop.body));
        assert.equal((await f.work()).version, before.version);
        f.clock.advance(1000);
        const changed = await f.command("PATCH", path, {
          status: "hiatus",
          expectedVersion: before.version,
        });
        assert.equal(changed.status, 200);
        assert.equal(changed.body.data.status, "hiatus");
        assert.equal(changed.body.data.visibility, "public");
        assert.equal(
          (
            await f.command("PATCH", path, {
              status: "completed",
              expectedVersion: before.version,
            })
          ).status,
          409,
        );
        const scheduled = await f.createChapter({
          ...f.chapterInput,
          title: "Another chapter",
          expectedWorkVersion: (await f.work()).version,
          content: f.content,
          publication: {
            kind: "later",
            acceptedGuidelines: true,
            publishAt: new Date(f.clock.now().getTime() + 60000).toISOString(),
          },
        });
        assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
        assert.equal(
          (
            await f.command("PATCH", path, {
              status: "completed",
              expectedVersion: (await f.work()).version,
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await f.command(
              "DELETE",
              `/works/${f.workId}/chapters/${scheduled.body.data.id}/schedule`,
              { expectedVersion: scheduled.body.data.version },
            )
          ).status,
          200,
        );
        const done = await f.command("PATCH", path, {
          status: "completed",
          expectedVersion: (await f.work()).version,
        });
        assert.equal(done.status, 200);
        assert.equal(done.body.data.status, "completed");
        assert.equal(
          (
            await f.h.db.chapter.findUniqueOrThrow({
              where: { id: f.chapter.id },
            })
          ).publishedRevisionId,
          f.chapter.publishedRevisionId,
        );
        assert.equal(
          (
            await f.createChapter({
              ...f.chapterInput,
              title: "Blocked chapter",
              expectedWorkVersion: (await f.work()).version,
            })
          ).status,
          409,
        );
        assert.equal(
          (
            await f.command("PATCH", path, {
              status: "releasing",
              expectedVersion: (await f.work()).version,
            })
          ).status,
          200,
        );
        await f.h.db.work.update({
          where: { id: f.workId },
          data: { locked: true },
        });
        assert.equal(
          (
            await f.command("PATCH", path, {
              status: "hiatus",
              expectedVersion: (await f.work()).version,
            })
          ).status,
          404,
        );
      } finally {
        await f.h.close();
      }
    },
  );
test("status requires published chapter, valid DTO and author write access", async () => {
  const f = await createChapterFixture();
  try {
    const path = `/works/${f.workId}/publication-status`;
    assert.equal(
      (
        await f.command("PATCH", path, {
          status: "completed",
          expectedVersion: 1,
        })
      ).status,
      409,
    );
    assert.equal(
      (await f.command("PATCH", path, { status: "draft", expectedVersion: 1 }))
        .status,
      400,
    );
    assert.equal(
      (
        await f.command("PATCH", `/works/${randomUUID()}/publication-status`, {
          status: "hiatus",
          expectedVersion: 1,
        })
      ).status,
      404,
    );
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    assert.equal(
      (await f.command("PATCH", path, { status: "hiatus", expectedVersion: 1 }))
        .status,
      403,
    );
  } finally {
    await f.h.close();
  }
});

for (const medium of ["novel", "comic"] as const)
  test(`${medium} permits scheduled revision of published chapter while Completed`, async () => {
    const f = await createPublishedFixture(medium);
    try {
      const scheduled = await f.command(
        "POST",
        `/works/${f.workId}/chapters/${f.chapter.id}/schedule`,
        {
          expectedVersion: f.chapter.version,
          acceptedGuidelines: true,
          publishAt: new Date(f.clock.now().getTime() + 1000).toISOString(),
        },
      );
      assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
      assert.equal(
        (
          await f.command("PATCH", `/works/${f.workId}/publication-status`, {
            status: "completed",
            expectedVersion: (await f.work()).version,
          })
        ).status,
        200,
      );
      f.clock.advance(1100);
      const job = await f.h.db.chapterSchedule.findFirstOrThrow({
        where: { chapterId: f.chapter.id },
      });
      const claim = await f.h.db.chapterSchedule.update({
        where: { id: job.id },
        data: {
          holder: randomUUID(),
          fence: { increment: 1 },
          leaseUntil: new Date(f.clock.now().getTime() + 60000),
        },
      });
      assert.equal(
        await f.h
          .resolve<ChapterPublicationWorker>(ChapterPublicationWorker)
          .process(claim),
        "done",
      );
      assert.equal((await f.work()).status, "completed");
    } finally {
      await f.h.close();
    }
  });
