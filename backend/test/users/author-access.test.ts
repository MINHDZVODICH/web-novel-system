import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionFixture } from "../helpers/session-fixture";
import { seedTestTerms, testTerms } from "../helpers/author-fixture";
import {
  AUTHOR_WRITE_ACCESS,
  AUTHOR_READ_ACCESS,
  type AuthorWriteAccess,
  type AuthorReadAccess,
} from "../../src/shared/contracts/author-access";
const path = "/api/v1/me/author-access";

test("accepting current terms enables an author once and preserves audit idempotency", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    const call = () =>
      f.h.request({
        method: "POST",
        path,
        token: f.session.accessToken,
        body: { accepted: true, termsVersion: 1 },
      });
    const first = await call();
    assert.equal(first.status, 200);
    assert.equal(first.body.data.role, "member");
    assert.equal(first.body.data.canCreateWork, true);
    assert.equal(first.body.data.canEditWork, true);
    const again = await call();
    assert.equal(again.status, 200);
    assert.equal(
      await f.h.db.authorAcceptance.count({
        where: { userId: f.session.user.id },
      }),
      1,
    );
    assert.equal(
      await f.h.db.auditLog.count({
        where: { actorId: f.session.user.id, action: "author.enabled" },
      }),
      1,
    );
  } finally {
    await f.h.close();
  }
});

test("stale or unaccepted terms never grant author access", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h, 2);
    const stale = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, "TERMS_409");
    const no = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: false, termsVersion: 2 },
    });
    assert.equal(no.status, 400);
    assert.equal(
      await f.h.db.authorAccess.count({ where: { userId: f.session.user.id } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});

test("admin role is not downgraded when accepting author terms", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { role: "admin" },
    });
    const r = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(r.status, 200);
    assert.equal(r.body.data.role, "admin");
    assert.equal(r.body.data.canCreateWork, true);
  } finally {
    await f.h.close();
  }
});

test("active permanent author restriction cannot be bypassed by enabling again", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    await f.h.db.authorRestriction.create({
      data: { userId: f.session.user.id, kind: "permanent" },
    });
    const r = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(r.status, 403);
    assert.equal(
      await f.h.db.authorAccess.count({ where: { userId: f.session.user.id } }),
      0,
    );
  } finally {
    await f.h.close();
  }
});

test("revoked author grant cannot be restored through acceptance", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    await f.h.db.authorAccess.create({
      data: {
        userId: f.session.user.id,
        state: "revoked",
        revokedAt: f.clock.now(),
      },
    });
    const r = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(r.status, 403);
    assert.equal(
      (
        await f.h.db.authorAccess.findUniqueOrThrow({
          where: { userId: f.session.user.id },
        })
      ).state,
      "revoked",
    );
  } finally {
    await f.h.close();
  }
});

test("a write restriction after session validation blocks transaction writes but preserves owner read", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    assert.equal(
      (
        await f.h.request({
          method: "POST",
          path,
          token: f.session.accessToken,
          body: { accepted: true, termsVersion: 1 },
        })
      ).status,
      200,
    );
    const principal = {
      userId: f.session.user.id,
      sessionId: f.session.sessionId,
      credentialGeneration: 0,
    };
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me",
          token: f.session.accessToken,
        })
      ).status,
      200,
    );
    await f.h.db.authorRestriction.create({
      data: {
        userId: f.session.user.id,
        kind: "temporary",
        endsAt: new Date(f.clock.now().getTime() + 86400000),
      },
    });
    const write = f.h.resolve<AuthorWriteAccess>(AUTHOR_WRITE_ACCESS);
    await assert.rejects(
      f.h.db.$transaction((tx) => write.assertAllowed(tx, principal)),
      (e: any) => e.status === 403 && e.code === "AUTHOR_403",
    );
    const read = f.h.resolve<AuthorReadAccess>(AUTHOR_READ_ACCESS);
    await read.assertAllowed(principal);
    const me = await f.h.request({
      method: "GET",
      path: "/api/v1/me",
      token: f.session.accessToken,
    });
    assert.equal(me.body.data.canAuthor, true);
    assert.equal(me.body.data.canCreateWork, false);
    assert.equal(me.body.data.canEditWork, false);
    f.clock.advance(86400001);
    await f.h.db.$transaction((tx) => write.assertAllowed(tx, principal));
  } finally {
    await f.h.close();
  }
});

test("invalid or unavailable terms are not accepted as an empty default policy", async () => {
  const f = await createSessionFixture();
  try {
    await seedTestTerms(f.h);
    await f.h.db.policyDocument.update({
      where: { slug: "author-terms" },
      data: { blocks: [] },
    });
    const get = await f.h.request({
      method: "GET",
      path: "/api/v1/policies/author-terms",
    });
    assert.equal(get.status, 503);
    const grant = await f.h.request({
      method: "POST",
      path,
      token: f.session.accessToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(grant.status, 503);
    assert.equal(
      await f.h.db.authorAccess.count({ where: { userId: f.session.user.id } }),
      0,
    );
  } finally {
    await f.h.db.policyDocument.update({
      where: { slug: "author-terms" },
      data: { blocks: testTerms },
    });
    await f.h.close();
  }
});
