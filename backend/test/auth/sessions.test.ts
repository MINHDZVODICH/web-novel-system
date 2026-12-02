import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionFixture } from "../helpers/session-fixture";

test("access JWT expires at 900 seconds and contains no provider credential", async () => {
  const f = await createSessionFixture();
  try {
    assert.equal(f.session.expiresIn, 900);
    assert.equal(f.session.tokenType, "Bearer");
    assert.equal(typeof f.session.sessionId, "string");
    assert.equal(f.session.refreshToken, undefined);
    const me = () =>
      f.h.request({
        method: "GET",
        path: "/api/v1/me",
        token: f.session.accessToken,
      });
    assert.equal((await me()).status, 200);
    f.clock.advance(899000);
    assert.equal((await me()).status, 200);
    f.clock.advance(2000);
    assert.equal((await me()).status, 401);
  } finally {
    await f.h.close();
  }
});

test("refresh rotates the token without extending the family deadline", async () => {
  const f = await createSessionFixture();
  try {
    const before = await f.h.db.refreshFamily.findUniqueOrThrow({
      where: { id: f.session.sessionId },
    });
    f.clock.advance(86400000);
    const next = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/refresh",
      cookie: f.cookie,
      body: {},
    });
    assert.equal(next.status, 200);
    assert.equal(next.body.data.sessionId, f.session.sessionId);
    assert.notEqual(next.setCookie[0].split(";")[0], f.cookie);
    const after = await f.h.db.refreshFamily.findUniqueOrThrow({
      where: { id: f.session.sessionId },
    });
    assert.equal(after.expiresAt.getTime(), before.expiresAt.getTime());
    const tokens = await f.h.db.refreshToken.findMany({
      where: { familyId: f.session.sessionId },
    });
    assert.equal(tokens.length, 2);
    assert.equal(tokens.filter((t) => t.consumedAt).length, 1);
    assert.ok(tokens.every((t) => /^[a-f0-9]{64}$/.test(t.hash)));
  } finally {
    await f.h.close();
  }
});

test("refresh token reuse commits family revocation, including the newer JWT", async () => {
  const f = await createSessionFixture();
  try {
    const first = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/refresh",
      cookie: f.cookie,
      body: {},
    });
    assert.equal(first.status, 200);
    const reused = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/refresh",
      cookie: f.cookie,
      body: {},
    });
    assert.equal(reused.status, 401);
    const family = await f.h.db.refreshFamily.findUniqueOrThrow({
      where: { id: f.session.sessionId },
    });
    assert.ok(family.revokedAt);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me",
          token: first.body.data.accessToken,
        })
      ).status,
      401,
    );
  } finally {
    await f.h.close();
  }
});

test("two parallel refreshes cannot leave a forked family usable", async () => {
  const f = await createSessionFixture();
  try {
    const rs = await Promise.all(
      [1, 2].map(() =>
        f.h.request({
          method: "POST",
          path: "/api/v1/auth/refresh",
          cookie: f.cookie,
          body: {},
        }),
      ),
    );
    assert.deepEqual(rs.map((r) => r.status).sort(), [200, 401]);
    assert.ok(
      (
        await f.h.db.refreshFamily.findUniqueOrThrow({
          where: { id: f.session.sessionId },
        })
      ).revokedAt,
    );
  } finally {
    await f.h.close();
  }
});

test("logout invalidates an unexpired access token and is safe to repeat", async () => {
  const f = await createSessionFixture();
  try {
    const out = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/logout",
      cookie: f.cookie,
      body: {},
    });
    assert.equal(out.status, 200);
    assert.equal(out.body.data, null);
    assert.match(out.setCookie[0], /Max-Age=0/);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me",
          token: f.session.accessToken,
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await f.h.request({
          method: "POST",
          path: "/api/v1/auth/logout",
          body: {},
        })
      ).status,
      200,
    );
  } finally {
    await f.h.close();
  }
});

test("account lock and generation changes invalidate tokens without waiting for expiry", async () => {
  const f = await createSessionFixture();
  try {
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { status: "locked" },
    });
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: "/api/v1/me",
          token: f.session.accessToken,
        })
      ).status,
      401,
    );
    await f.h.db.user.update({
      where: { id: f.session.user.id },
      data: { status: "active", credentialGeneration: { increment: 1 } },
    });
    assert.equal(
      (
        await f.h.request({
          method: "POST",
          path: "/api/v1/auth/refresh",
          cookie: f.cookie,
          body: {},
        })
      ).status,
      401,
    );
  } finally {
    await f.h.close();
  }
});

test("an expired 30-day family cannot be revived using its refresh cookie", async () => {
  const f = await createSessionFixture();
  try {
    f.clock.advance(30 * 86400000 + 1);
    const r = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/refresh",
      cookie: f.cookie,
      body: {},
    });
    assert.equal(r.status, 401);
  } finally {
    await f.h.close();
  }
});
test("unknown keys, foreign issuers and role claims never replace server authorization", async () => {
  const f = await createSessionFixture();
  try {
    const { SignJWT } = await import("jose");
    const key = new TextEncoder().encode(process.env.JWT_SIGNING_KEY);
    const now = Math.floor(f.clock.now().getTime() / 1000);
    const make = (kid: string, issuer: string) =>
      new SignJWT({ sid: f.session.sessionId, gen: 0, role: "admin" })
        .setProtectedHeader({ alg: "HS256", kid })
        .setSubject(f.session.user.id)
        .setIssuer(issuer)
        .setAudience("novelverse-web")
        .setIssuedAt(now)
        .setExpirationTime(now + 900)
        .sign(key);
    for (const token of [
      await make("unknown-key", "novelverse"),
      await make("current", "cognito-provider"),
    ])
      assert.equal(
        (await f.h.request({ method: "GET", path: "/api/v1/me", token }))
          .status,
        401,
      );
    const token = await make("current", "novelverse");
    const me = await f.h.request({ method: "GET", path: "/api/v1/me", token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.role, "member");
    assert.equal(me.body.data.canAuthor, false);
  } finally {
    await f.h.close();
  }
});
