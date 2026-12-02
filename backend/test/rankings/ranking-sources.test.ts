import { test } from "node:test";
import assert from "node:assert/strict";
import { rankingsFixture, utcDay } from "./helpers";
import { rankingWindow } from "../../src/features/rankings/ranking-period";
import {
  READING_RANKING_STATISTICS,
  RANKING_PEOPLE_ACCESS,
  CATALOG_RANKING_ACCESS,
  type ReadingRankingStatistics,
  type RankingPeopleAccess,
  type CatalogRankingAccess,
} from "../../src/shared/contracts/rankings";
import { MEDIA_URL_ACCESS } from "../../src/shared/contracts/media";
test("sources_use_daily_metrics_and_current_visibility", async () => {
  const f = await rankingsFixture("comic");
  try {
    const now = f.clock.now(),
      day = utcDay(now),
      w = rankingWindow("week", now),
      id = f.session.user.id;
    await f.h.db
      .$executeRaw`INSERT INTO actor_daily_achievements(account_id,day,reader_completed_count,author_view_count) VALUES(${id}::uuid,${day}::date,2,7)`;
    await f.h.db
      .$executeRaw`INSERT INTO public_work_view_daily_buckets(work_id,day,views) VALUES(${f.workId}::uuid,${day}::date,9007199254740993)`;
    const stats = f.h.resolve<ReadingRankingStatistics>(
        READING_RANKING_STATISTICS,
      ),
      people = f.h.resolve<RankingPeopleAccess>(RANKING_PEOPLE_ACCESS),
      works = f.h.resolve<CatalogRankingAccess>(CATALOG_RANKING_ACCESS);
    await f.h.db.$transaction(async (tx) => {
      assert.equal(
        (await stats.accountScores(tx, "readers", w)).find(
          (x) => x.entityId === id,
        )?.score,
        2n,
      );
      assert.equal(
        (await stats.accountScores(tx, "authors", w)).find(
          (x) => x.entityId === id,
        )?.score,
        7n,
      );
      const list = await people.current(tx, [id]);
      assert.equal(list.length, 1);
      for (const key of ["email", "role", "status", "credentialState"])
        assert.ok(!(key in list[0]));
      assert.equal(
        (await works.workCandidates(tx, w, "safe")).find(
          (x) => x.entityId === f.workId,
        )?.score,
        9007199254740993n,
      );
      assert.ok((await works.coverageFrom(tx, now)) instanceof Date);
    });
    await f.h.db.authorAccess.update({
      where: { userId: id },
      data: { state: "revoked" },
    });
    assert.equal(
      (await stats.accountScores(f.h.db, "authors", w)).find(
        (x) => x.entityId === id,
      )?.score,
      7n,
    );
    assert.equal((await people.current(f.h.db, [id])).length, 1);
    await f.h.db.user.update({ where: { id }, data: { status: "locked" } });
    assert.equal((await people.current(f.h.db, [id])).length, 0);
    await f.h.db.user.update({ where: { id }, data: { status: "active" } });
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { effectiveContentRating: "mature" },
    });
    assert.equal((await works.current(f.h.db, [f.workId], "safe")).length, 0);
    assert.equal((await works.current(f.h.db, [f.workId], "all")).length, 1);
    for (const patch of [
      { visibility: "hidden" },
      { visibility: "public", locked: true },
      { locked: false, status: "draft", visibility: "private" },
    ]) {
      await f.h.db.work.update({ where: { id: f.workId }, data: patch });
      assert.equal((await works.current(f.h.db, [f.workId], "all")).length, 0);
    }
    await f.h.db.work.update({
      where: { id: f.workId },
      data: { status: "releasing", visibility: "public" },
    });
    await f.h.db.chapter.update({
      where: { id: f.chapter.id },
      data: { publishedRevisionId: null },
    });
    assert.equal((await works.current(f.h.db, [f.workId], "all")).length, 0);
    const media = f.h.resolve<any>(MEDIA_URL_ACCESS),
      old = media.access;
    media.access = async () => {
      throw new Error("database lookup failure");
    };
    await assert.rejects(
      works.cover({ ...(await f.work()), medium: "comic" }),
      /database lookup failure/,
    );
    media.access = old;
  } finally {
    await f.h.close();
  }
});
