import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { createSessionFixture } from "../helpers/session-fixture";
import { DatabaseService } from "../../src/core/database/database.service";
import { ListsService, isListSlugConflict, MAX_LIST_SLUG_ATTEMPTS } from "../../src/features/lists/lists.service";
import { ApiFailure } from "../../src/shared/filters/api-exception.filter";

async function createTestUser(h: any, prefix = "lister") {
  const hex = randomUUID().replace(/-/g, "").slice(0, 8);
  const cleanPrefix = prefix.replace(/[^A-Za-z0-9]/g, "");
  const username = `${cleanPrefix}${hex}`.slice(0, 20);
  const input = {
    username,
    email: `${username}@example.com`,
    password: "Password123!",
  };
  const reg = await h.request({
    method: "POST",
    path: "/api/v1/auth/register",
    body: input,
  });
  assert.equal(reg.status, 201);
  const login = await h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: { login: input.username, password: input.password },
  });
  assert.equal(login.status, 200);
  return {
    userId: login.body.data.user.id,
    token: login.body.data.accessToken,
    username: input.username,
  };
}

test("Finding 4 regression: deterministic concurrent list creation forces real P2002 slug branch and retries without 503", { timeout: 30000 }, async () => {
  const f = await createSessionFixture();
  const h = f.h;
  const db = h.resolve(DatabaseService);
  const origTransaction = db.transaction.bind(db);

  let precheckArrived = 0;
  let realP2002Count = 0;

  let releaseBarrier!: () => void;
  let barrierTimer: NodeJS.Timeout | null = null;
  const barrierPromise = new Promise<void>((resolve, reject) => {
    releaseBarrier = resolve;
    barrierTimer = setTimeout(() => {
      reject(new Error("Deterministic slug barrier timeout after 8000ms"));
    }, 8000);
  });

  try {
    const userA = { userId: f.session.user.id, token: f.session.accessToken, username: f.input.username };
    const userB = await createTestUser(h, "listb");

    const listsService = h.resolve(ListsService);
    assert.ok(listsService, "ListsService must be resolvable from harness");

    const commonTitle = `Concurrent Deterministic List ${randomUUID().slice(0, 8)}`;
    const baseSlug = commonTitle.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

    // Proxy DatabaseService.transaction to synchronize prechecks and count real P2002 unique violations
    db.transaction = async (run: any, ...opts: any[]) => {
      return origTransaction(async (tx: any) => {
        const origReadingList = tx.readingList;
        const readingListProxy = new Proxy(origReadingList, {
          get(target, prop, receiver) {
            if (prop === "findUnique") {
              return async (...args: any[]) => {
                const res = await target.findUnique(...args);
                if (args[0]?.where?.slug === baseSlug && precheckArrived < 2) {
                  precheckArrived++;
                  if (precheckArrived === 1) {
                    await barrierPromise;
                  } else if (precheckArrived === 2) {
                    releaseBarrier();
                  }
                }
                return res;
              };
            }
            if (prop === "create") {
              return async (...args: any[]) => {
                try {
                  return await target.create(...args);
                } catch (err: unknown) {
                  if (isListSlugConflict(err)) {
                    realP2002Count++;
                  }
                  throw err;
                }
              };
            }
            const val = Reflect.get(target, prop, receiver);
            return typeof val === "function" ? val.bind(target) : val;
          },
        });

        const txProxy = new Proxy(tx, {
          get(target, prop, receiver) {
            if (prop === "readingList") {
              return readingListProxy;
            }
            const val = Reflect.get(target, prop, receiver);
            return typeof val === "function" ? val.bind(target) : val;
          },
        });

        return run(txProxy);
      }, ...opts);
    };

    // Fire two creation requests concurrently with identical title
    const [resA, resB] = await Promise.all([
      h.request({
        method: "POST",
        path: "/api/v1/lists",
        token: userA.token,
        body: { title: commonTitle, description: "List from User A", isPublic: true },
      }),
      h.request({
        method: "POST",
        path: "/api/v1/lists",
        token: userB.token,
        body: { title: commonTitle, description: "List from User B", isPublic: true },
      }),
    ]);

    // Neither request must fail with 503
    assert.notEqual(resA.status, 503, `User A received 503: ${JSON.stringify(resA.body)}`);
    assert.notEqual(resB.status, 503, `User B received 503: ${JSON.stringify(resB.body)}`);

    // Both requests must succeed with 201 Created
    assert.equal(resA.status, 201, `User A creation status: ${resA.status}`);
    assert.equal(resB.status, 201, `User B creation status: ${resB.status}`);

    // Assert that the real P2002 branch was executed on the database
    assert.ok(
      realP2002Count >= 1,
      `Real P2002 unique constraint conflict must be reached and counted (got ${realP2002Count})`,
    );

    const slugA = resA.body.data.slug;
    const slugB = resB.body.data.slug;

    // The two slugs must be distinct
    assert.notEqual(slugA, slugB, "Concurrent list slugs must be unique");

    // One list gets baseSlug, the second gets suffixed slug
    const slugs = [slugA, slugB];
    assert.ok(slugs.includes(baseSlug), `One slug must be baseSlug "${baseSlug}", got: ${slugs}`);
    const suffixed = slugs.find((s) => s !== baseSlug)!;
    assert.ok(
      suffixed.startsWith(`${baseSlug}-`),
      `Suffixed slug "${suffixed}" must start with "${baseSlug}-"`,
    );

    // Verify both lists are resolvable via public catalog slug endpoint
    const getListA = await h.request({
      method: "GET",
      path: `/api/v1/catalog/lists/${slugA}`,
    });
    assert.equal(getListA.status, 200, `List A must be retrievable by slug: ${slugA}`);

    const getListB = await h.request({
      method: "GET",
      path: `/api/v1/catalog/lists/${slugB}`,
    });
    assert.equal(getListB.status, 200, `List B must be retrievable by slug: ${slugB}`);
  } finally {
    if (barrierTimer) clearTimeout(barrierTimer);
    try {
      releaseBarrier();
    } catch {}
    db.transaction = origTransaction;
    await h.close();
  }
});

test("isListSlugConflict helper narrows specifically to ReadingList slug constraint", { timeout: 10000 }, () => {
  // 1. Matches ReadingList with target: ['slug']
  const slugErr = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
    meta: { modelName: "ReadingList", target: ["slug"] },
  });
  assert.equal(isListSlugConflict(slugErr), true, "ReadingList slug target must match");

  // 2. Matches lists_slug_key constraint target
  const keyErr = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
    meta: { modelName: "ReadingList", target: ["lists_slug_key"] },
  });
  assert.equal(isListSlugConflict(keyErr), true, "lists_slug_key target must match");

  // 3. Rejects unrelated model
  const userErr = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
    meta: { modelName: "User", target: ["slug"] },
  });
  assert.equal(isListSlugConflict(userErr), false, "Non-ReadingList model must be rejected");

  // 4. Rejects unrelated field on ReadingList (e.g. id)
  const idErr = new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "7.10.1",
    meta: { modelName: "ReadingList", target: ["id"] },
  });
  assert.equal(isListSlugConflict(idErr), false, "Non-slug field target on ReadingList must be rejected");

  // 5. Rejects non-P2002 errors
  const otherErr = new Prisma.PrismaClientKnownRequestError("Foreign key failed", {
    code: "P2003",
    clientVersion: "7.10.1",
    meta: { modelName: "ReadingList", target: ["owner_id"] },
  });
  assert.equal(isListSlugConflict(otherErr), false, "Non-P2002 error code must be rejected");

  // 6. Rejects general Error
  assert.equal(isListSlugConflict(new Error("Generic DB error")), false, "Generic error must be rejected");
});

test("Exhausted list slug conflicts map to documented 409 CONFLICT_409", { timeout: 15000 }, async () => {
  const f = await createSessionFixture();
  const h = f.h;
  try {
    const listsService = h.resolve(ListsService);

    // Force tx.readingList.create to always throw slug P2002 error
    const db = (listsService as any).db;
    const origTransaction = db.transaction.bind(db);

    const slugErr = new Prisma.PrismaClientKnownRequestError("Unique constraint failed on lists_slug_key", {
      code: "P2002",
      clientVersion: "7.10.1",
      meta: { modelName: "ReadingList", target: ["slug"] },
    });

    db.transaction = async (cb: any, opts: any) => {
      return origTransaction(async (tx: any) => {
        tx.readingList.create = async () => {
          throw slugErr;
        };
        return cb(tx);
      }, opts);
    };

    let res: any;
    try {
      res = await h.request({
        method: "POST",
        path: "/api/v1/lists",
        token: f.session.accessToken,
        body: {
          title: "Always Conflicting List",
          description: "Test description",
          isPublic: true,
        },
      });
    } finally {
      db.transaction = origTransaction;
    }

    assert.equal(res.status, 409, "Must return 409 status");
    assert.equal(res.body.error.code, "CONFLICT_409", "Must return CONFLICT_409 code");
  } finally {
    await h.close();
  }
});

test("Unrelated errors during list creation are preserved without retry", { timeout: 15000 }, async () => {
  const f = await createSessionFixture();
  const h = f.h;
  try {
    const listsService = h.resolve(ListsService);

    const db = (listsService as any).db;
    const origTransaction = db.transaction.bind(db);

    const unrelatedErr = new Prisma.PrismaClientKnownRequestError("Foreign key constraint failed", {
      code: "P2003",
      clientVersion: "7.10.1",
      meta: { modelName: "ReadingList", target: ["owner_id"] },
    });

    let createAttempts = 0;
    db.transaction = async (cb: any, opts: any) => {
      return origTransaction(async (tx: any) => {
        tx.readingList.create = async () => {
          createAttempts++;
          throw unrelatedErr;
        };
        return cb(tx);
      }, opts);
    };

    let res: any;
    try {
      res = await h.request({
        method: "POST",
        path: "/api/v1/lists",
        token: f.session.accessToken,
        body: {
          title: "Unrelated Error List",
          description: "Test description",
          isPublic: true,
        },
      });
    } finally {
      db.transaction = origTransaction;
    }

    assert.equal(createAttempts, 1, "Unrelated error must NOT trigger slug retries; exactly 1 attempt");
    assert.notEqual(res.status, 409, "Unrelated error must NOT be mapped to 409");
  } finally {
    await h.close();
  }
});
