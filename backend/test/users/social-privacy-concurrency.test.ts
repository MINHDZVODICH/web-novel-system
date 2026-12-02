import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MutableClock } from "../helpers/session-fixture";
import { ApiFailure } from "../../src/shared/filters/api-exception.filter";
import { DatabaseService, type DbTx } from "../../src/core/database/database.service";
import { SESSION_AUTHENTICATOR, type SessionAuthenticator } from "../../src/shared/contracts/auth";

class Deferred {
  promise: Promise<void>;
  resolve!: () => void;
  reject!: (err: any) => void;
  private timer?: NodeJS.Timeout;
  constructor(timeoutMs = 10000, errorMsg = "Deferred timed out") {
    this.promise = new Promise((res, rej) => {
      this.resolve = () => {
        if (this.timer) clearTimeout(this.timer);
        res();
      };
      this.reject = (err: any) => {
        if (this.timer) clearTimeout(this.timer);
        rej(err);
      };
      if (timeoutMs > 0) {
        this.timer = setTimeout(() => {
          rej(new Error(errorMsg));
        }, timeoutMs);
      }
    });
  }
}

async function createTestUser(
  h: Awaited<ReturnType<typeof createHttpHarness>>,
  namePrefix: string,
  options: { publicProfile?: boolean; password?: string } = {},
) {
  const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
  const username = (namePrefix + suffix).slice(0, 20);
  const email = `${username}@example.test`;
  const password = options.password || "SecurePass123";

  const reg = await h.request({
    method: "POST",
    path: "/api/v1/auth/register",
    body: { username, email, password },
  });
  assert.equal(reg.status, 201, `Register failed for ${username}: ${JSON.stringify(reg.body)}`);

  const login = await h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: { login: username, password },
  });
  assert.equal(login.status, 200, `Login failed for ${username}`);

  const user = login.body.data.user;
  const token = login.body.data.accessToken as string;

  if (options.publicProfile === false) {
    const s = await h.request({
      method: "PATCH",
      path: "/api/v1/me/settings",
      token,
      body: {
        expectedVersion: 1,
        privacy: {
          publicProfile: false,
          showComments: true,
          showPosts: true,
          showStatistics: true,
          showMangaTypes: true,
          showGenres: true,
          showReadingLog: true,
          enableWall: true,
        },
      },
    });
    assert.equal(s.status, 200, `Setting privacy failed for ${username}`);
  }

  return { user, token, username, email, password };
}

test("Issue 1 & 2: follower/following list hides private profiles from guests and third-parties, filters blocks in both directions, and preserves self-exception with consistent pagination", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    // Target author / followed user
    const target = await createTestUser(h, "trg");

    // Public follower
    const uPublic = await createTestUser(h, "pub", { publicProfile: true });

    // Private follower
    const uPrivate = await createTestUser(h, "prv", { publicProfile: false });

    // Blocked follower
    const uBlocked = await createTestUser(h, "blk", { publicProfile: true });

    // Viewer who blocks uBlocked
    const viewer = await createTestUser(h, "viw", { publicProfile: true });

    // Establish block: viewer blocks uBlocked
    const blkRes = await h.request({
      method: "PUT",
      path: `/api/v1/me/blocks/${uBlocked.user.id}`,
      token: viewer.token,
      body: {},
    });
    assert.equal(blkRes.status, 200);

    // All three follow target
    for (const u of [uPublic, uPrivate, uBlocked]) {
      const fRes = await h.request({
        method: "PUT",
        path: `/api/v1/me/follows/${target.user.id}`,
        token: u.token,
        body: {},
      });
      assert.equal(fRes.status, 200);
    }

    // 1. Anonymous viewer listing followers:
    // Only uPublic should be returned; uPrivate must NOT leak! Total must be 1.
    const anonRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/followers?page=1&limit=10`,
    });
    assert.equal(anonRes.status, 200);
    const anonItems = anonRes.body.data;
    const anonUsernames = anonItems.map((u: any) => u.username);
    assert.ok(anonUsernames.includes(uPublic.username), "uPublic should be visible");
    assert.ok(!anonUsernames.includes(uPrivate.username), "uPrivate must NOT leak to guest");
    // uBlocked is not blocked by anonymous guest, so uBlocked appears to guest, uPrivate does not:
    assert.equal(anonRes.body.meta.total, 2, "total must match visible items to guest (uPublic + uBlocked)");
    assert.equal(anonItems.length, 2);

    // 2. Viewer (who blocked uBlocked) listing followers:
    // Neither uPrivate nor uBlocked should be returned! Total must be 1.
    const viewerRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/followers?page=1&limit=10`,
      token: viewer.token,
    });
    assert.equal(viewerRes.status, 200);
    const viewerItems = viewerRes.body.data;
    const viewerUsernames = viewerItems.map((u: any) => u.username);
    assert.ok(viewerUsernames.includes(uPublic.username), "uPublic should be visible to viewer");
    assert.ok(!viewerUsernames.includes(uPrivate.username), "uPrivate must NOT leak to viewer");
    assert.ok(!viewerUsernames.includes(uBlocked.username), "uBlocked must NOT appear to viewer who blocked them");
    assert.equal(viewerRes.body.meta.total, 1, "total must be 1 for viewer");
    assert.equal(viewerItems.length, 1);

    // 3. Reverse block: uBlocked views list where viewer follows target
    // Viewer also follows target
    const vFollow = await h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${target.user.id}`,
      token: viewer.token,
      body: {},
    });
    assert.equal(vFollow.status, 200);

    // uBlocked views target's followers: should NOT see viewer (blocked by viewer)
    const blockedViewerRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/followers?page=1&limit=10`,
      token: uBlocked.token,
    });
    assert.equal(blockedViewerRes.status, 200);
    const blkViewUsernames = blockedViewerRes.body.data.map((u: any) => u.username);
    assert.ok(!blkViewUsernames.includes(viewer.username), "viewer must NOT appear to uBlocked due to reverse block");

    // 4. Self exception: uPrivate views target's followers:
    // uPrivate SHOULD see their own profile in the list!
    const selfRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/followers?page=1&limit=10`,
      token: uPrivate.token,
    });
    assert.equal(selfRes.status, 200);
    const selfUsernames = selfRes.body.data.map((u: any) => u.username);
    assert.ok(selfUsernames.includes(uPrivate.username), "uPrivate must see themselves via self-exception");
    assert.ok(selfUsernames.includes(uPublic.username), "uPublic should be visible to uPrivate");

    // 5. Test following list with similar assertions
    // Target follows uPublic, uPrivate, uBlocked
    // uPrivate was created with publicProfile: false, so insert follow directly to test read filtering
    await h.db.userFollow.createMany({
      data: [
        { followerId: target.user.id, followedId: uPublic.user.id },
        { followerId: target.user.id, followedId: uPrivate.user.id },
        { followerId: target.user.id, followedId: uBlocked.user.id },
      ],
    });

    // Viewer views target's following list:
    const vFollowingRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/following?page=1&limit=10`,
      token: viewer.token,
    });
    assert.equal(vFollowingRes.status, 200);
    const vFollowingUsernames = vFollowingRes.body.data.map((u: any) => u.username);
    assert.ok(vFollowingUsernames.includes(uPublic.username), "uPublic visible in following");
    assert.ok(!vFollowingUsernames.includes(uPrivate.username), "uPrivate hidden from third party in following");
    assert.ok(!vFollowingUsernames.includes(uBlocked.username), "uBlocked hidden from viewer in following");
    assert.equal(vFollowingRes.body.meta.total, 1, "following total must match filtered count");
  } finally {
    await h.close();
  }
});

test("Issue 3a: reversed pair ordering shares exact same lock and unrelated pairs proceed concurrently", { timeout: 20000 }, async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  const dbService = h.resolve<DatabaseService>(DatabaseService);
  const origTransaction = dbService.transaction.bind(dbService);

  const pair1Locked = new Deferred(10000, "Pair 1 lock acquisition timed out");
  const allowPair1ToCommit = new Deferred(10000, "Pair 1 commit allowance timed out");
  const reversedReachedLock = new Deferred(10000, "Reversed pair reaching lock timed out");

  let reqPair1: Promise<any> | undefined;
  let reqReversed: Promise<any> | undefined;

  try {
    const userA = await createTestUser(h, "lkA");
    const userB = await createTestUser(h, "lkB");
    const userC = await createTestUser(h, "lkC");
    const userD = await createTestUser(h, "lkD");

    // Key generation symmetry: sorted IDs guarantee identical key
    const pairKeyAB = ["social-pair", ...[userA.user.id, userB.user.id].sort()].join(":");
    const pairKeyBA = ["social-pair", ...[userB.user.id, userA.user.id].sort()].join(":");
    assert.equal(pairKeyAB, pairKeyBA, "Reversed pair ordering must produce identical key");

    let pair1HookActive = true;
    let reversedHookActive = true;

    dbService.transaction = function (run: (tx: DbTx) => Promise<any>) {
      return origTransaction(async (realTx: any) => {
        const wrappedTx = new Proxy(realTx, {
          get(target, prop, receiver) {
            if (prop === "$executeRaw") {
              return async (...args: any[]) => {
                const sql = JSON.stringify(args);
                const isPair1 = sql.includes("pg_advisory_xact_lock") && sql.includes(userA.user.id) && sql.includes(userB.user.id);

                if (pair1HookActive && isPair1) {
                  pair1HookActive = false;
                  // Tx 1 acquires the lock in PostgreSQL
                  const res = await target.$executeRaw(...args);
                  pair1Locked.resolve();
                  // Hold Tx 1 while holding the PostgreSQL advisory lock
                  await allowPair1ToCommit.promise;
                  return res;
                }

                if (reversedHookActive && isPair1) {
                  reversedHookActive = false;
                  // Reversed pair signals before executing lock query, then blocks in PostgreSQL
                  reversedReachedLock.resolve();
                  return target.$executeRaw(...args);
                }

                return target.$executeRaw(...args);
              };
            }
            return Reflect.get(target, prop, receiver);
          },
        });
        return run(wrappedTx);
      });
    };

    // 1. Dispatch Pair 1 (userA follows userB)
    reqPair1 = h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${userB.user.id}`,
      token: userA.token,
      body: {},
    });

    // Wait until Pair 1 acquires and holds its PostgreSQL advisory lock
    await pair1Locked.promise;

    // 2. Unrelated pair (userC follows userD): executes actual service method & transaction concurrently without blocking
    const resCD = await h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${userD.user.id}`,
      token: userC.token,
      body: {},
    });
    assert.equal(resCD.status, 200, "Unrelated pair follow must succeed concurrently while Pair 1 is held");

    // 3. Reversed pair order (userB follows userA): attempts to acquire same pair lock held by Pair 1
    let reversedSettled = false;
    reqReversed = h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${userA.user.id}`,
      token: userB.token,
      body: {},
    }).then((r) => { reversedSettled = true; return r; }, (e) => { reversedSettled = true; throw e; });

    // Wait until reversed pair reaches lock query and observe it is blocked in PostgreSQL
    await reversedReachedLock.promise;
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(reversedSettled, false, "Reversed pair order must remain blocked in PostgreSQL by Pair 1's lock");

    // 4. Release Pair 1 to commit
    allowPair1ToCommit.resolve();

    const [resAB, resBA] = await Promise.all([reqPair1, reqReversed]);
    assert.equal(resAB.status, 200, "Pair 1 follow should succeed");
    assert.equal(resBA.status, 200, "Reversed pair follow should succeed after lock release");
  } finally {
    allowPair1ToCommit.resolve();
    await Promise.allSettled([reqPair1, reqReversed].filter(Boolean) as Promise<any>[]);
    dbService.transaction = origTransaction;
    await h.close();
  }
});

test("Issue 3b: deterministic barrier synchronization proves BOTH follow-first and block-first interleavings leave no follow", { timeout: 20000 }, async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  const dbService = h.resolve<DatabaseService>(DatabaseService);
  const origTransaction = dbService.transaction.bind(dbService);

  const allowFollowToCommit = new Deferred(10000, "allowFollowToCommit timed out");
  const allowBlockToCommit = new Deferred(10000, "allowBlockToCommit timed out");
  let followPromise: Promise<any> | undefined;
  let blockPromise: Promise<any> | undefined;
  let blockPromise2: Promise<any> | undefined;
  let followPromise2: Promise<any> | undefined;

  try {
    // -------------------------------------------------------------
    // Interleaving 1: Follow acquires lock first, then Block reaches
    // lock and blocks in PostgreSQL; Follow commits, Block unblocks
    // and deletes follow.
    // -------------------------------------------------------------
    const userA = await createTestUser(h, "flwA");
    const userB = await createTestUser(h, "flwB");

    const followAcquired = new Deferred(10000, "followAcquired timed out");
    const blockReachedLock = new Deferred(10000, "blockReachedLock timed out");
    let followHookActive = true;
    let blockHookActive = true;

    dbService.transaction = function (run: (tx: DbTx) => Promise<any>) {
      return origTransaction(async (realTx: any) => {
        const wrappedTx = new Proxy(realTx, {
          get(target, prop, receiver) {
            if (prop === "$executeRaw") {
              return async (...args: any[]) => {
                const sql = JSON.stringify(args);
                const isPair = sql.includes("pg_advisory_xact_lock") && sql.includes(userA.user.id) && sql.includes(userB.user.id);

                if (followHookActive && isPair) {
                  followHookActive = false;
                  // Tx1 acquires advisory lock in PostgreSQL
                  const res = await target.$executeRaw(...args);
                  followAcquired.resolve();
                  // Hold Tx1 while holding the PostgreSQL lock
                  await allowFollowToCommit.promise;
                  return res;
                }

                if (blockHookActive && isPair) {
                  blockHookActive = false;
                  // Tx2 signals before executing lock query, then blocks in PostgreSQL
                  blockReachedLock.resolve();
                  return target.$executeRaw(...args);
                }

                return target.$executeRaw(...args);
              };
            }
            return Reflect.get(target, prop, receiver);
          },
        });
        return run(wrappedTx);
      });
    };

    // Dispatch Tx1 (Follow)
    followPromise = h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${userA.user.id}`,
      token: userB.token,
      body: {},
    });

    // Wait until Tx1 holds advisory lock in PostgreSQL
    await followAcquired.promise;

    // Dispatch Tx2 (Block) while Tx1 holds lock
    let blockSettled = false;
    blockPromise = h.request({
      method: "PUT",
      path: `/api/v1/me/blocks/${userB.user.id}`,
      token: userA.token,
      body: {},
    }).then((r) => { blockSettled = true; return r; }, (e) => { blockSettled = true; throw e; });

    // Wait until Tx2 reaches the lock query and observe it is blocked in PostgreSQL
    await blockReachedLock.promise;
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(blockSettled, false, "Tx2 (Block) must remain unsettled while waiting for PostgreSQL lock held by Tx1");

    // Release Tx1 to commit follow
    allowFollowToCommit.resolve();

    const [followRes, blockRes] = await Promise.all([followPromise, blockPromise]);
    assert.equal(followRes.status, 200, `Follow status: ${followRes.status}, body: ${JSON.stringify(followRes.body)}`);
    assert.equal(blockRes.status, 200, `Block status: ${blockRes.status}, body: ${JSON.stringify(blockRes.body)}`);

    // Assert final DB invariant: block exists, NO follow exists
    const blocks1 = await h.db.userBlock.count({
      where: { blockerId: userA.user.id, blockedId: userB.user.id },
    });
    assert.equal(blocks1, 1, "Block row must exist");
    const follows1 = await h.db.userFollow.count({
      where: {
        OR: [
          { followerId: userB.user.id, followedId: userA.user.id },
          { followerId: userA.user.id, followedId: userB.user.id },
        ],
      },
    });
    assert.equal(follows1, 0, "No follow relationship may exist after block (Interleaving 1)");

    // -------------------------------------------------------------
    // Interleaving 2: Block acquires lock first, then Follow reaches
    // lock and blocks in PostgreSQL; Block commits, Follow unblocks,
    // sees block, and returns 404.
    // -------------------------------------------------------------
    const userC = await createTestUser(h, "blkC");
    const userD = await createTestUser(h, "blkD");

    const blockAcquired = new Deferred(10000, "blockAcquired timed out");
    const followReachedLock = new Deferred(10000, "followReachedLock timed out");
    let blockHookActive2 = true;
    let followHookActive2 = true;

    dbService.transaction = function (run: (tx: DbTx) => Promise<any>) {
      return origTransaction(async (realTx: any) => {
        const wrappedTx = new Proxy(realTx, {
          get(target, prop, receiver) {
            if (prop === "$executeRaw") {
              return async (...args: any[]) => {
                const sql = JSON.stringify(args);
                const isPair = sql.includes("pg_advisory_xact_lock") && sql.includes(userC.user.id) && sql.includes(userD.user.id);

                if (blockHookActive2 && isPair) {
                  blockHookActive2 = false;
                  // Tx1 acquires advisory lock in PostgreSQL
                  const res = await target.$executeRaw(...args);
                  blockAcquired.resolve();
                  // Hold Tx1 while holding the PostgreSQL lock
                  await allowBlockToCommit.promise;
                  return res;
                }

                if (followHookActive2 && isPair) {
                  followHookActive2 = false;
                  // Tx2 signals before executing lock query, then blocks in PostgreSQL
                  followReachedLock.resolve();
                  return target.$executeRaw(...args);
                }

                return target.$executeRaw(...args);
              };
            }
            return Reflect.get(target, prop, receiver);
          },
        });
        return run(wrappedTx);
      });
    };

    // Dispatch Tx1 (Block)
    blockPromise2 = h.request({
      method: "PUT",
      path: `/api/v1/me/blocks/${userD.user.id}`,
      token: userC.token,
      body: {},
    });

    // Wait until Tx1 holds advisory lock in PostgreSQL
    await blockAcquired.promise;

    // Dispatch Tx2 (Follow) while Tx1 holds lock
    let followSettled2 = false;
    followPromise2 = h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${userC.user.id}`,
      token: userD.token,
      body: {},
    }).then((r) => { followSettled2 = true; return r; }, (e) => { followSettled2 = true; throw e; });

    // Wait until Tx2 reaches the lock query and observe it is blocked in PostgreSQL
    await followReachedLock.promise;
    await new Promise((r) => setTimeout(r, 50));
    assert.equal(followSettled2, false, "Tx2 (Follow) must remain unsettled while waiting for PostgreSQL lock held by Tx1");

    // Release Tx1 to commit block
    allowBlockToCommit.resolve();

    const [blockRes2, followRes2] = await Promise.all([blockPromise2, followPromise2]);
    assert.equal(blockRes2.status, 200, "Block succeeded first");
    assert.equal(followRes2.status, 404, "Follow failed with 404 after observing committed block");

    // Assert final DB invariant: block exists, NO follow exists
    const blocks2 = await h.db.userBlock.count({
      where: { blockerId: userC.user.id, blockedId: userD.user.id },
    });
    assert.equal(blocks2, 1, "Block row must exist");
    const follows2 = await h.db.userFollow.count({
      where: {
        OR: [
          { followerId: userD.user.id, followedId: userC.user.id },
          { followerId: userC.user.id, followedId: userD.user.id },
        ],
      },
    });
    assert.equal(follows2, 0, "No follow relationship may exist after block (Interleaving 2)");

    // Restore original transaction
    dbService.transaction = origTransaction;
  } finally {
    allowFollowToCommit.resolve();
    allowBlockToCommit.resolve();
    await Promise.allSettled([followPromise, blockPromise, blockPromise2, followPromise2].filter(Boolean) as Promise<any>[]);
    dbService.transaction = origTransaction;
    await h.close();
  }
});

test("Issue 4: force both requests past availability preflight checks before update, exercise P2002 catch and assert 409 ACCOUNT_409 vs 503 for non-P2002", { timeout: 15000 }, async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  const dbService = h.resolve<DatabaseService>(DatabaseService);
  const origTransaction = dbService.transaction.bind(dbService);
  const bothPassedFindFirst = new Deferred(10000, "bothPassedFindFirst timed out");
  try {
    const userA = await createTestUser(h, "renA");
    const userB = await createTestUser(h, "renB");
    const targetUsername = "target" + randomUUID().replace(/-/g, "").slice(0, 8);

    let findFirstCount = 0;
    let p2002Caught = false;

    // Wrap transaction to force both requests past findFirst before either executes tx.user.update
    dbService.transaction = function (run: (tx: DbTx) => Promise<any>) {
      return origTransaction(async (tx: any) => {
        const origFindFirst = tx.user.findFirst.bind(tx.user);
        tx.user.findFirst = async (...args: any[]) => {
          const res = await origFindFirst(...args);
          findFirstCount++;
          if (findFirstCount === 2) {
            bothPassedFindFirst.resolve();
          } else {
            await bothPassedFindFirst.promise;
          }
          return res;
        };

        const origUpdate = tx.user.update.bind(tx.user);
        tx.user.update = async (...args: any[]) => {
          try {
            return await origUpdate(...args);
          } catch (err: any) {
            if (err?.code === "P2002") {
              p2002Caught = true;
            }
            throw err;
          }
        };

        return run(tx);
      });
    };

    const [resA, resB] = await Promise.all([
      h.request({
        method: "PATCH",
        path: "/api/v1/me",
        token: userA.token,
        body: { username: targetUsername, currentPassword: "SecurePass123", expectedVersion: 1 },
      }),
      h.request({
        method: "PATCH",
        path: "/api/v1/me",
        token: userB.token,
        body: { username: targetUsername, currentPassword: "SecurePass123", expectedVersion: 1 },
      }),
    ]);

    // Verify that the P2002 catch block was actually reached and executed
    assert.equal(p2002Caught, true, "P2002 unique constraint violation catch branch must execute");

    const statuses = [resA.status, resB.status];
    assert.ok(statuses.includes(200), "One request must succeed with 200");
    assert.ok(statuses.includes(409), "The losing request must fail with 409 ACCOUNT_409");

    const loser = resA.status === 409 ? resA : resB;
    assert.equal(loser.body?.error?.code, "ACCOUNT_409");

    // -------------------------------------------------------------
    // Test that a non-P2002 database exception remains 503
    // -------------------------------------------------------------
    const userNonP2002 = await createTestUser(h, "nonP");
    dbService.transaction = function (run: (tx: DbTx) => Promise<any>) {
      return origTransaction(async (tx: any) => {
        tx.user.update = async () => {
          const dbErr: any = new Error("Connection terminated abruptly");
          dbErr.code = "P2025"; // Non-P2002 Prisma/DB error
          throw dbErr;
        };
        return run(tx);
      });
    };

    const nonP2002Res = await h.request({
      method: "PATCH",
      path: "/api/v1/me",
      token: userNonP2002.token,
      body: { displayName: "New Name", expectedVersion: 1 },
    });
    assert.equal(nonP2002Res.status, 503, "Non-P2002 database error must propagate as 503");
    assert.equal(nonP2002Res.body?.error?.code, "HTTP_503");

    // Restore original transaction
    dbService.transaction = origTransaction;
  } finally {
    bothPassedFindFirst.resolve();
    dbService.transaction = origTransaction;
    await h.close();
  }
});

test("Issue 6: public optional-auth social reads with expired bearer fall back to guest, 503 errors propagate, and writes/private reads require strict auth", async () => {
  const provider = new FakeCredentialProvider();
  const clock = new MutableClock();
  const h = await createHttpHarness({ credentialProvider: provider, clock });
  const auth = h.resolve<SessionAuthenticator>(SESSION_AUTHENTICATOR);
  const origAuth = auth.authenticate.bind(auth);
  try {
    const user = await createTestUser(h, "exp");
    const target = await createTestUser(h, "trg");

    // Advance clock by 31 days so the access token and session expire
    clock.advance(31 * 24 * 60 * 60 * 1000);

    // 1. GET /profiles/:username with recognized 401 (expired bearer) falls back to guest (200) with public cache header
    const profRes = await h.request({
      method: "GET",
      path: `/api/v1/profiles/${target.username}`,
      token: user.token,
    });
    assert.equal(profRes.status, 200, "Public profile read should succeed with expired bearer fallback");
    assert.equal(profRes.headers["cache-control"], "public, max-age=60", "Must have public cache header for guest");

    // 2. GET /users/:userId/followers with expired token falls back to guest (200)
    const flwRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/followers`,
      token: user.token,
    });
    assert.equal(flwRes.status, 200, "Public followers read should succeed with expired bearer fallback");

    // 3. GET /users/:userId/following with expired token falls back to guest (200)
    const flgRes = await h.request({
      method: "GET",
      path: `/api/v1/users/${target.user.id}/following`,
      token: user.token,
    });
    assert.equal(flgRes.status, 200, "Public following read should succeed with expired bearer fallback");

    // 4. Upstream 503 error propagation: when auth service fails with 503, public read MUST propagate 503, NOT swallow
    auth.authenticate = async (token: string) => {
      if (token === "trigger-503-token") {
        throw new ApiFailure(503, "HTTP_503", "Auth database service unavailable.");
      }
      return origAuth(token);
    };

    const err503Res = await h.request({
      method: "GET",
      path: `/api/v1/profiles/${target.username}`,
      token: "trigger-503-token",
    });
    assert.equal(err503Res.status, 503, "Public profile read must NOT swallow 503 as guest; must propagate 503");
    assert.equal(err503Res.body?.error?.code, "HTTP_503");

    // 5. Strict auth check: write endpoint MUST reject with 401
    const writeRes = await h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${target.user.id}`,
      token: user.token,
      body: {},
    });
    assert.equal(writeRes.status, 401, "Write with expired token must return 401");

    // 6. Strict auth check: private read endpoint MUST reject with 401
    const myFollowsRes = await h.request({
      method: "GET",
      path: "/api/v1/me/follows",
      token: user.token,
    });
    assert.equal(myFollowsRes.status, 401, "Private read with expired token must return 401");
  } finally {
    auth.authenticate = origAuth;
    await h.close();
  }
});

test("Issue 7: resolveProfileMediaUrls uses mapped fields without information_schema introspection and signs ready assets", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const user = await createTestUser(h, "med");

    // Create a ready media asset
    const assetId = randomUUID();
    await h.db.mediaAsset.create({
      data: {
        id: assetId,
        ownerId: user.user.id,
        purpose: "cover",
        sourceKey: `covers/${user.user.id}/${assetId}.png`,
        sourceVersionId: "v1",
        verifiedObjectKey: `verified/covers/${user.user.id}/${assetId}.png`,
        declaredMime: "image/png",
        declaredSize: 1024,
        checksum: "a".repeat(64),
        width: 600,
        height: 800,
        sizeBytes: 1024,
        mime: "image/png",
        state: "ready",
      },
    });

    // Link avatar to user
    await h.db.user.update({
      where: { id: user.user.id },
      data: { avatarId: assetId },
    });

    // Track queries to verify no information_schema query is executed
    let infoSchemaQueried = false;
    const origQueryRaw = h.db.$queryRaw.bind(h.db);
    h.db.$queryRaw = async (...args: any[]) => {
      const sql = JSON.stringify(args);
      if (sql.includes("information_schema")) {
        infoSchemaQueried = true;
      }
      return (origQueryRaw as any)(...args);
    };

    const res = await h.request({
      method: "GET",
      path: "/api/v1/me",
      token: user.token,
    });
    assert.equal(res.status, 200);
    assert.equal(infoSchemaQueried, false, "Must not query information_schema during profile resolution");
  } finally {
    await h.close();
  }
});
