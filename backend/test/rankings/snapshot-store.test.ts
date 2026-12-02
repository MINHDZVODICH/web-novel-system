import { randomUUID } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { rankingsFixture } from "./helpers";
import { createHttpHarness } from "../helpers/http-harness";
import { createSessionFixture } from "../helpers/session-fixture";
import {
  SESSION_AUTHENTICATOR,
  type SessionAuthenticator,
} from "../../src/shared/contracts/auth";
import { RankingSnapshotService } from "../../src/features/rankings/ranking-snapshot.service";
import { RankingSnapshotRepository } from "../../src/features/rankings/ranking-snapshot.repository";
import { APP_CONFIG } from "../../src/config/env";
import {
  CATALOG_RANKING_ACCESS,
  READING_RANKING_STATISTICS,
} from "../../src/shared/contracts/rankings";
async function fixture() {
  const f = await rankingsFixture();
  const p = await f.h
    .resolve<SessionAuthenticator>(SESSION_AUTHENTICATOR)
    .authenticate(f.session.accessToken);
  return {
    ...f,
    p,
    service: f.h.resolve<RankingSnapshotService>(RankingSnapshotService),
  };
}
const req = { board: "authors", period: "day" } as const;
test("snapshot_is_atomic_and_survives_new_app_instance", async () => {
  const f = await fixture();
  let next: Awaited<ReturnType<typeof createHttpHarness>> | undefined,
    closed = false;
  try {
    const t = (await f.start()).body.data.ticket;
    f.clock.advance(3000);
    await f.event(t);
    const first = await f.service.create(f.p, req);
    const score = async (id: string, db = f.h.db) =>
      (
        await db.$queryRaw<
          any[]
        >`SELECT score FROM ranking_snapshot_rows WHERE snapshot_id=${id}::uuid AND entity_id=${f.session.user.id}::uuid`
      )[0].score;
    assert.equal(await score(first.snapshot.id), 1n);
    const guest = await f.start({ guest: true });
    f.clock.advance(3000);
    await f.event(guest.body.data.ticket, {
      guest: true,
      cookie: guest.setCookie[0].split(";")[0],
    });
    const newer = await f.service.create(f.p, req);
    assert.equal(await score(newer.snapshot.id), 2n);
    assert.equal(await score(first.snapshot.id), 1n);
    const repo = f.h.resolve<RankingSnapshotRepository>(
        RankingSnapshotRepository,
      ),
      original = repo.insert.bind(repo);
    const before = await f.h.db.rankingSnapshot.count({
      where: { requesterId: f.p.userId },
    });
    repo.insert = async (...args: Parameters<typeof repo.insert>) => {
      await original(...args);
      throw new Error("snapshot transaction rollback");
    };
    await assert.rejects(
      f.service.create(f.p, req),
      /snapshot transaction rollback/,
    );
    repo.insert = original;
    assert.equal(
      await f.h.db.rankingSnapshot.count({
        where: { requesterId: f.p.userId },
      }),
      before,
    );
    const cfg = f.h.resolve<any>(APP_CONFIG);
    await f.h.close();
    closed = true;
    next = await createHttpHarness({
      clock: f.clock,
      credentialProvider: f.provider,
      overrides: [{ provide: APP_CONFIG, useValue: cfg }],
    });
    const loaded = await next
      .resolve<RankingSnapshotService>(RankingSnapshotService)
      .open(next.db, f.p, first.token, req);
    assert.equal(loaded.asOf.toISOString(), first.snapshot.asOf.toISOString());
    assert.equal(await score(first.snapshot.id, next.db), 1n);
    const raw = await next.db.rankingSnapshotRow.findMany({
      where: { snapshotId: first.snapshot.id },
    });
    assert.ok(
      !Object.keys(raw[0]).some((k) =>
        ["name", "title", "username", "body"].includes(k),
      ),
    );
  } finally {
    if (!closed) await f.h.close();
    await next?.close();
  }
});
test("snapshot_ownership_expiry_and_context", async () => {
  const f = await fixture(),
    other = await createSessionFixture();
  try {
    const first = await f.service.create(f.p, req),
      p2 = await other.h
        .resolve<SessionAuthenticator>(SESSION_AUTHENTICATOR)
        .authenticate(other.session.accessToken);
    const status = (s: number) => (e: any) => e.status === s;
    await assert.rejects(
      f.service.open(f.h.db, p2, first.token, req),
      status(404),
    );
    await assert.rejects(
      f.service.open(f.h.db, f.p, "A".repeat(43), req),
      status(404),
    );
    await assert.rejects(
      f.service.open(f.h.db, f.p, first.token, { ...req, board: "readers" }),
      status(409),
    );
    f.clock.advance(3600000);
    assert.equal(
      (
        await f.service.open(f.h.db, f.p, first.token, req)
      ).window.start.getTime(),
      first.snapshot.window.start.getTime(),
    );
    f.clock.advance(23 * 3600000);
    await assert.rejects(
      f.service.open(f.h.db, f.p, first.token, req),
      status(410),
    );
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
test("snapshot_quota_is_shared_and_atomic_and_insufficient_differs_from_empty", async () => {
  const f = await fixture();
  try {
    const works = f.h.resolve<any>(CATALOG_RANKING_ACCESS);
    works.coverageFrom = async () =>
      new Date(f.clock.now().getTime() + 86400000);
    const insufficient = await f.service.create(f.p, {
      board: "works",
      period: "last_month",
      mode: "safe",
    });
    assert.equal(insufficient.snapshot.state, "insufficient_data");
    const rs = await Promise.allSettled(
      Array.from({ length: 6 }, () => f.service.create(f.p, req)),
    );
    assert.equal(rs.filter((r) => r.status === "fulfilled").length, 5);
    const failure = rs.find(
      (r) => r.status === "rejected",
    ) as PromiseRejectedResult;
    assert.equal(failure.reason.status, 429);
    assert.ok(failure.reason.details.retryAfterSeconds > 0);
    assert.equal(
      (
        await f.service.open(f.h.db, f.p, insufficient.token, {
          board: "works",
          period: "last_month",
          mode: "safe",
        })
      ).state,
      "insufficient_data",
    );
  } finally {
    await f.h.close();
  }
});

test("snapshot_mode_is_required_for_works_at_database_boundary", async () => {
  const f = await fixture(),
    id = randomUUID();
  try {
    const now = f.clock.now();
    await assert.rejects(
      f.h.db.rankingSnapshot.create({
        data: {
          id,
          tokenHash:
            randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", ""),
          requesterId: f.p.userId,
          board: "works",
          period: "day",
          mode: null,
          periodStart: now,
          periodEnd: new Date(now.getTime() + 86400000),
          asOf: now,
          expiresAt: new Date(now.getTime() + 86400000),
          state: "empty",
        },
      }),
      /check|constraint/i,
    );
  } finally {
    await f.h.db.rankingSnapshot.deleteMany({ where: { id } });
    await f.h.close();
  }
});
