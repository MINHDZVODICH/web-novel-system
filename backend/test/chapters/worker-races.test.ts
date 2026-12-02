import { test } from "node:test";
import assert from "node:assert/strict";
import { createChapterFixture } from "../helpers/chapter-fixture";
import { ChapterPublicationWorker } from "../../src/features/chapters/publication-worker";
import { ChapterScheduleRepository } from "../../src/features/chapters/chapter-schedule.repository";
const body = "The full scheduled chapter body. ".repeat(16);
const scheduled = async (
  f: Awaited<ReturnType<typeof createChapterFixture>>,
  offset = 1000,
) =>
  f.createChapter({
    ...f.chapterInput,
    content: { kind: "text", body },
    publication: {
      kind: "later",
      acceptedGuidelines: true,
      publishAt: new Date(f.clock.now().getTime() + offset).toISOString(),
    },
  });
test("server worker publishes fixed snapshot after browser session expires", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f, 370 * 86400000);
    assert.equal(r.status, 201);
    await f.h.db.refreshFamily.updateMany({
      where: { userId: f.session.user.id },
      data: { revokedAt: f.clock.now() },
    });
    f.clock.advance(370 * 86400000 + 1000);
    const worker = f.h.resolve<ChapterPublicationWorker>(
      ChapterPublicationWorker,
    );
    // The persistent test DB may contain older due jobs. A real worker handles
    // multiple batches; do not assume this fixture is among the first 20 claims.
    let done = 0;
    let drained = false;
    for (let batch = 0; batch < 100; batch++) {
      const result = await worker.runOnce({ limit: 20 });
      done += result.done;
      if (result.claimed === 0) {
        drained = true;
        break;
      }
    }
    assert.equal(drained, true, "Test queue did not drain within 100 batches");
    assert.ok(done >= 1);
    const c = await f.h.db.chapter.findUniqueOrThrow({
      where: { id: r.body.data.id },
    });
    assert.equal(c.publishedRevisionId, r.body.data.draftRevisionId);
    assert.equal(c.scheduledRevisionId, null);
    const w = await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } });
    assert.equal(w.visibility, "public");
    assert.equal(w.publishedChapterCount, 1);
    assert.equal((await worker.runOnce({ limit: 20 })).done, 0);
  } finally {
    await f.h.close();
  }
});
test("live ban blocks without publishing, then releases after 60 second recheck", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    assert.equal(r.status, 201);
    await f.h.db.authorRestriction.create({
      data: {
        userId: f.session.user.id,
        scope: "author_write",
        kind: "permanent",
      },
    });
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
      ChapterPublicationWorker,
    );
    assert.equal((await worker.runOnce({ limit: 20 })).blocked, 1);
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      0,
    );
    assert.equal(
      (
        await f.h.db.chapter.findUniqueOrThrow({
          where: { id: r.body.data.id },
        })
      ).scheduledRevisionId,
      r.body.data.draftRevisionId,
    );
    await f.h.db.authorRestriction.updateMany({
      where: { userId: f.session.user.id },
      data: { revokedAt: f.clock.now() },
    });
    f.clock.advance(60000);
    assert.equal((await worker.runOnce({ limit: 20 })).done, 1);
  } finally {
    await f.h.close();
  }
});
test("cancel wins after worker claim; stale worker cannot publish or retry", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    f.clock.advance(1100);
    const repo = f.h.resolve<ChapterScheduleRepository>(
        ChapterScheduleRepository,
      ),
      worker = f.h.resolve<ChapterPublicationWorker>(ChapterPublicationWorker);
    const [claim] = await repo.claim(1, f.clock);
    assert.ok(claim);
    const cancelled = await f.command(
      "DELETE",
      `/works/${f.workId}/chapters/${r.body.data.id}/schedule`,
      { expectedVersion: r.body.data.version },
    );
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled.body));
    assert.equal(await worker.process(claim), "stale");
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      0,
    );
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: claim.id },
        })
      ).state,
      "cancelled",
    );
  } finally {
    await f.h.close();
  }
});
test("two workers claim each job once; old fence after lease expiry cannot publish", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    f.clock.advance(1100);
    const repo = f.h.resolve<ChapterScheduleRepository>(
        ChapterScheduleRepository,
      ),
      worker = f.h.resolve<ChapterPublicationWorker>(ChapterPublicationWorker);
    const [one, two] = await Promise.all([
      repo.claim(1, f.clock),
      repo.claim(1, f.clock),
    ]);
    assert.equal(one.length + two.length, 1);
    const old = one[0] || two[0];
    f.clock.advance(60001);
    const [newer] = await repo.claim(1, f.clock);
    assert.ok(newer);
    assert.equal(newer.id, old.id);
    assert.ok(newer.fence > old.fence);
    assert.equal(await worker.process(old), "stale");
    assert.equal(await worker.process(newer), "done");
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      1,
    );
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: old.id },
        })
      ).state,
      "done",
    );
  } finally {
    await f.h.close();
  }
});
test("two due scheduled chapters publish independently and first publication changes work once", async () => {
  const f = await createChapterFixture();
  try {
    const a = await scheduled(f),
      b = await f.createChapter({
        ...f.chapterInput,
        title: "Chapter two",
        expectedWorkVersion: 3,
        content: { kind: "text", body },
        publication: {
          kind: "later",
          acceptedGuidelines: true,
          publishAt: new Date(f.clock.now().getTime() + 1000).toISOString(),
        },
      });
    assert.equal(a.status, 201);
    assert.equal(b.status, 201, JSON.stringify(b.body));
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
      ChapterPublicationWorker,
    );
    const outcomes = await Promise.all([
      worker.runOnce({ limit: 1 }),
      worker.runOnce({ limit: 1 }),
    ]);
    assert.equal(
      outcomes.reduce((n, x) => n + x.done, 0),
      2,
    );
    const w = await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } });
    assert.equal(w.publishedChapterCount, 2);
    assert.equal(w.status, "releasing");
    assert.equal(w.visibility, "public");
  } finally {
    await f.h.close();
  }
});
test("work lock blocks scheduled release until unlocked; expired session is irrelevant", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    assert.equal(r.status, 201);
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: true },
    });
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
      ChapterPublicationWorker,
    );
    const job = await f.h.db.chapterSchedule.findFirstOrThrow({
      where: { chapterId: r.body.data.id },
    });
    await worker.runOnce({ limit: 20 });
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: job.id },
        })
      ).state,
      "blocked",
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      0,
    );
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { locked: false },
    });
    f.clock.advance(60000);
    await worker.runOnce({ limit: 20 });
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: job.id },
        })
      ).state,
      "done",
    );
  } finally {
    await f.h.close();
  }
});
test("worker commit wins before Cancel and Cancel reports conflict", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
        ChapterPublicationWorker,
      ),
      repo = f.h.resolve<ChapterScheduleRepository>(ChapterScheduleRepository);
    const [claim] = await repo.claim(1, f.clock);
    assert.equal(await worker.process(claim), "done");
    const cancel = await f.command(
      "DELETE",
      `/works/${f.workId}/chapters/${r.body.data.id}/schedule`,
      { expectedVersion: r.body.data.version },
    );
    assert.equal(cancel.status, 409);
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: claim.id },
        })
      ).state,
      "done",
    );
  } finally {
    await f.h.close();
  }
});
test("transient publication failure preserves draft and retries after one second", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
        ChapterPublicationWorker,
      ),
      repo = f.h.resolve<ChapterScheduleRepository>(ChapterScheduleRepository);
    const original = worker.drafts.works.applyChange.bind(worker.drafts.works);
    let fail = true;
    worker.drafts.works.applyChange = async (...args) => {
      if (fail) {
        fail = false;
        throw new Error("temporary database failure");
      }
      return original(...args);
    };
    const [claim] = await repo.claim(1, f.clock);
    assert.equal(await worker.process(claim), "retry");
    assert.equal(
      (
        await f.h.db.chapter.findUniqueOrThrow({
          where: { id: r.body.data.id },
        })
      ).publishedRevisionId,
      null,
    );
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: claim.id },
        })
      ).state,
      "retry",
    );
    f.clock.advance(1000);
    const [again] = await repo.claim(1, f.clock);
    assert.equal(await worker.process(again), "done");
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      1,
    );
  } finally {
    await f.h.close();
  }
});
test("revoked author grant and completed unpublished story stay blocked", async () => {
  const f = await createChapterFixture();
  try {
    const r = await scheduled(f);
    f.clock.advance(1100);
    const worker = f.h.resolve<ChapterPublicationWorker>(
      ChapterPublicationWorker,
    );
    const job = await f.h.db.chapterSchedule.findFirstOrThrow({
      where: { chapterId: r.body.data.id },
    });
    await f.h.db.authorAccess.update({
      where: { userId: f.session.user.id },
      data: { state: "revoked" },
    });
    await worker.runOnce({ limit: 20 });
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: job.id },
        })
      ).state,
      "blocked",
    );
    await f.h.db.authorAccess.update({
      where: { userId: f.session.user.id },
      data: { state: "granted" },
    });
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { status: "completed" },
    });
    f.clock.advance(60000);
    await worker.runOnce({ limit: 20 });
    assert.equal(
      (
        await f.h.db.chapterSchedule.findUniqueOrThrow({
          where: { id: job.id },
        })
      ).state,
      "blocked",
    );
    assert.equal(
      (await f.h.db.work.findUniqueOrThrow({ where: { id: f.workId } }))
        .publishedChapterCount,
      0,
    );
  } finally {
    await f.h.close();
  }
});
