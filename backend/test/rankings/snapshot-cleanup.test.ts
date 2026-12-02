import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes, createHash } from "node:crypto";
import { peopleBoardFixture, workBoardFixture } from "./board-fixtures";
import { RankingCleanupWorker } from "../../src/features/rankings/ranking-cleanup.worker";
function seed(owner: string, expiresAt: Date) {
  const token = randomBytes(32).toString("base64url");
  return {
    token,
    data: {
      id: randomUUID(),
      requesterId: owner,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      board: "readers",
      period: "day",
      periodStart: new Date(0),
      periodEnd: new Date(86400000),
      asOf: new Date(expiresAt.getTime() - 86400000),
      expiresAt,
      state: "empty",
    },
  };
}
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  return { promise, release };
}
test("cleanup_preserves_live_snapshots_and_serializes_workers", async () => {
  const f = await peopleBoardFixture(0);
  try {
    const live = await f.get();
    assert.equal(live.status, 200);
    const old = Array.from({ length: 501 }, () =>
        seed(f.session.user.id, new Date(0)),
      ),
      recent = seed(
        f.session.user.id,
        new Date(f.clock.now().getTime() - 23 * 3600000),
      );
    await f.h.db.rankingSnapshot.createMany({
      data: [...old.map((x) => x.data), recent.data],
    });
    await f.h.db.rankingSnapshotRow.create({
      data: {
        snapshotId: old[0].data.id,
        rank: 1n,
        score: 1n,
        entityId: randomUUID(),
        entityKind: "person",
      },
    });
    await f.h.db.rankingSnapshotRateBucket.create({
      data: {
        requesterId: f.session.user.id,
        bucketAt: new Date(0),
        amount: 6,
      },
    });
    const before = await f.h.db.actorDailyAchievement.findMany({
        where: { accountId: f.session.user.id },
      }),
      worker = f.h.resolve<RankingCleanupWorker>(RankingCleanupWorker);
    assert.equal(
      (await f.get("readers", "period=day&snapshot=" + recent.token)).status,
      410,
    );
    const result = await worker.runOnce();
    assert.equal(result.snapshotsRemoved, 500);
    assert.equal(result.quotaBucketsRemoved >= 1, true);
    assert.equal(
      await f.h.db.rankingSnapshot.count({
        where: { requesterId: f.session.user.id, expiresAt: new Date(0) },
      }),
      1,
    );
    await worker.runOnce();
    assert.equal(
      await f.h.db.rankingSnapshotRow.count({
        where: { snapshotId: old[0].data.id },
      }),
      0,
    );
    assert.equal(
      (await f.get("readers", "period=day&snapshot=" + old[0].token)).status,
      404,
    );
    assert.equal(
      (await f.get("readers", "period=day&snapshot=" + recent.token)).status,
      410,
    );
    assert.equal(
      (await f.get("readers", "period=day&snapshot=" + live.body.meta.snapshot))
        .status,
      200,
    );
    assert.deepEqual(
      await f.h.db.actorDailyAchievement.findMany({
        where: { accountId: f.session.user.id },
      }),
      before,
    );
    assert.equal(
      await f.h.db.rankingSnapshotRateBucket.count({
        where: { requesterId: f.session.user.id },
      }),
      1,
    );
    await assert.rejects(worker.runOnce({ limit: 0 }), RangeError);
    await assert.rejects(worker.runOnce({ limit: 501 }), RangeError);
  } finally {
    await f.h.db.rankingSnapshot.deleteMany({
      where: { requesterId: f.session.user.id },
    });
    await f.close();
  }
});
test("cleanup_skip_locked_and_lease_do_not_block_or_double_delete", async () => {
  const f = await peopleBoardFixture(0),
    held = gate(),
    release = gate();
  let locking: Promise<any> = Promise.resolve();
  try {
    const a = seed(f.session.user.id, new Date(0)),
      b = seed(f.session.user.id, new Date(1000));
    await f.h.db.rankingSnapshot.createMany({ data: [a.data, b.data] });
    locking = f.h.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM ranking_snapshots WHERE id=${a.data.id}::uuid FOR UPDATE`;
        held.release();
        await release.promise;
      },
      { timeout: 10000 },
    );
    await held.promise;
    const worker = f.h.resolve<RankingCleanupWorker>(RankingCleanupWorker);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        worker.runOnce(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("cleanup waited for locked snapshot")),
            2000,
          );
        }),
      ]);
      assert.equal(result.snapshotsRemoved, 1);
    } finally {
      clearTimeout(timer);
    }
    assert.equal(
      await f.h.db.rankingSnapshot.count({ where: { id: a.data.id } }),
      1,
    );
    release.release();
    await locking;
    const leaseHeld = gate(),
      leaseRelease = gate();
    const lease = f.h.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('rankings:cleanup',0))`;
        leaseHeld.release();
        await leaseRelease.promise;
      },
      { timeout: 10000 },
    );
    try {
      await leaseHeld.promise;
      assert.deepEqual(await worker.runOnce(), {
        snapshotsRemoved: 0,
        quotaBucketsRemoved: 0,
      });
    } finally {
      leaseRelease.release();
      await lease;
    }
    assert.equal((await worker.runOnce()).snapshotsRemoved, 1);
  } finally {
    release.release();
    await Promise.allSettled([locking]);
    await f.h.db.rankingSnapshot.deleteMany({
      where: { requesterId: f.session.user.id },
    });
    await f.close();
  }
});
test("snapshot_expiring_during_signing_returns410_and_never_partial_success", async () => {
  const f = await workBoardFixture();
  try {
    const original = f.port.cover.bind(f.port);
    let changed = false;
    f.port.cover = async (w: any) => {
      if (!changed) {
        changed = true;
        f.clock.advance(86400000);
      }
      return original(w);
    };
    const r = await f.get();
    assert.equal(r.status, 410, JSON.stringify(r.body));
    assert.equal(r.body.error.code, "RANKING_SNAPSHOT_EXPIRED");
    assert.equal(r.body.success, false);
  } finally {
    await f.close();
  }
});

test("cleanup_and_requester_account_cascade_finish_without_lock_cycle", async () => {
  const f = await peopleBoardFixture(0),
    id = randomUUID(),
    held = gate(),
    release = gate();
  let locking: Promise<any> = Promise.resolve(),
    deletion: Promise<any> = Promise.resolve(),
    clean: Promise<any> = Promise.resolve();
  try {
    await f.h.db.user.create({
      data: {
        id,
        username: "c67" + id.slice(0, 8),
        usernameKey: "c67" + id.slice(0, 8),
        displayName: "Cascade test",
        email: id + "@example.test",
        emailKey: id + "@example.test",
        identityState: "ready",
      },
    });
    const old = seed(id, new Date(0));
    await f.h.db.rankingSnapshot.create({ data: old.data });
    await f.h.db.rankingSnapshotRow.create({
      data: {
        snapshotId: old.data.id,
        rank: 1n,
        score: 1n,
        entityId: randomUUID(),
        entityKind: "person",
      },
    });
    await f.h.db.rankingSnapshotRateBucket.create({
      data: { requesterId: id, bucketAt: new Date(0), amount: 1 },
    });
    locking = f.h.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM ranking_snapshots WHERE id=${old.data.id}::uuid FOR UPDATE`;
        held.release();
        await release.promise;
      },
      { timeout: 15000 },
    );
    await held.promise;
    const name = "uc67-account-" + id;
    deletion = f.h.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT set_config('application_name',${name},true)`;
        await tx.user.delete({ where: { id } });
      },
      { timeout: 15000 },
    );
    const deadline = Date.now() + 4000;
    for (;;) {
      const rows = await f.h.db.$queryRaw<
        any[]
      >`SELECT 1 FROM pg_stat_activity WHERE application_name=${name} AND wait_event_type='Lock'`;
      if (rows.length) break;
      if (Date.now() > deadline)
        throw new Error("account cascade lock barrier timeout");
      await new Promise((r) => setTimeout(r, 10));
    }
    clean = f.h.resolve<RankingCleanupWorker>(RankingCleanupWorker).runOnce();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        clean,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error("cleanup blocked on account cascade")),
            2000,
          );
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
    release.release();
    await Promise.all([locking, deletion]);
    assert.equal(
      await f.h.db.rankingSnapshot.count({ where: { id: old.data.id } }),
      0,
    );
    assert.equal(
      await f.h.db.rankingSnapshotRow.count({
        where: { snapshotId: old.data.id },
      }),
      0,
    );
    assert.equal(
      await f.h.db.rankingSnapshotRateBucket.count({
        where: { requesterId: id },
      }),
      0,
    );
  } finally {
    release.release();
    await Promise.allSettled([locking, deletion, clean]);
    await f.h.db.user.deleteMany({ where: { id } });
    await f.close();
  }
});
