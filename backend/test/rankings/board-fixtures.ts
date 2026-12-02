import { randomUUID } from "node:crypto";
import { createSessionFixture } from "../helpers/session-fixture";
import { rankingsFixture, utcDay } from "./helpers";
import {
  READING_RANKING_STATISTICS,
  CATALOG_RANKING_ACCESS,
} from "../../src/shared/contracts/rankings";
export async function peopleBoardFixture(count = 60) {
  const f = await createSessionFixture(),
    prefix = "uc67" + randomUUID().slice(0, 8),
    day = new Date(utcDay(f.clock.now()));
  const persons = Array.from({ length: count }, (_, i) => ({
    id: randomUUID(),
    username: "r" + prefix + i,
    usernameKey: ("r" + prefix + i).toLowerCase(),
    email: randomUUID() + "@example.test",
    emailKey: randomUUID() + "@example.test",
    displayName: prefix + " Name " + String(i).padStart(3, "0"),
    identityState: "ready",
    status: "active",
  }));
  if (count) {
    await f.h.db.user.createMany({ data: persons });
    await f.h.db.actorDailyAchievement.createMany({
      data: persons.map((p, i) => ({
        accountId: p.id,
        day,
        readerCompletedCount: i === 0 ? 9007199254740993n : 1000n - BigInt(i),
        authorViewCount: 2n * (i === 0 ? 9007199254740993n : 1000n - BigInt(i)),
      })),
    });
  }
  const port = f.h.resolve<any>(READING_RANKING_STATISTICS),
    original = port.accountScores.bind(port),
    ids = new Set(persons.map((p) => p.id));
  port.accountScores = async (...args: any[]) =>
    (await original(...args)).filter((r: any) => ids.has(r.entityId));
  const get = (
    board = "readers",
    query = "period=day",
    token = f.session.accessToken,
  ) =>
    f.h.request({
      method: "GET",
      path: "/api/v1/rankings/" + board + (query ? "?" + query : ""),
      token,
    });
  return {
    ...f,
    persons,
    prefix,
    day,
    get,
    close: async () => {
      if (count)
        await f.h.db.user.deleteMany({
          where: { id: { in: persons.map((p) => p.id) } },
        });
      await f.h.close();
    },
  };
}
export async function workBoardFixture() {
  const all = await Promise.all([
      rankingsFixture("novel"),
      rankingsFixture("comic"),
      rankingsFixture("novel"),
    ]),
    f = all[0],
    ids = all.map((x) => x.workId),
    prefix = "uc67work" + randomUUID().slice(0, 6);
  for (const [i, item] of all.entries()) {
    await f.h.db.work.update({
      where: { id: item.workId },
      data: { title: prefix + " " + i },
    });
    await f.h.db
      .$executeRaw`INSERT INTO public_work_view_daily_buckets(work_id,day,views) VALUES(${item.workId}::uuid,${utcDay(f.clock.now())}::date,${BigInt(30 - i * 10)})`;
  }
  const port = f.h.resolve<any>(CATALOG_RANKING_ACCESS),
    original = port.workCandidates.bind(port);
  port.workCandidates = async (...args: any[]) =>
    (await original(...args)).filter((r: any) => ids.includes(r.entityId));
  port.coverageFrom = async () => new Date(0);
  const get = (query = "period=day&limit=2") =>
    f.h.request({
      method: "GET",
      path: "/api/v1/rankings/works?" + query,
      token: f.session.accessToken,
    });
  return {
    ...f,
    all,
    ids,
    prefix,
    port,
    get,
    close: async () => {
      for (const x of all) await x.h.close();
    },
  };
}
