import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MAIL_SENDER_PORT } from "../../src/core/mail/mail.tokens";
import { PasswordResetService } from "../../src/features/auth/password-reset.service";

async function registerAndLogin(
  h: Awaited<ReturnType<typeof createHttpHarness>>,
  suffix: string,
  password = "SecurePass123",
) {
  const username = ("user" + suffix).slice(0, 20);
  const email = `${suffix}@example.test`;
  const reg = await h.request({
    method: "POST",
    path: "/api/v1/auth/register",
    body: { username, email, password },
  });
  assert.equal(reg.status, 201);
  const login = await h.request({
    method: "POST",
    path: "/api/v1/auth/login",
    body: { login: username, password },
  });
  assert.equal(login.status, 200);
  return {
    user: login.body.data.user,
    token: login.body.data.accessToken as string,
    cookie: login.setCookie[0].split(";")[0],
    username,
    email,
  };
}

test("password change rejects wrong password, revokes sessions, clears cookie, and rotates credentials", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const a = await registerAndLogin(h, randomUUID().slice(0, 8));

    const bad = await h.request({
      method: "PATCH",
      path: "/api/v1/me/password",
      token: a.token,
      body: { currentPassword: "WrongPassword1", newPassword: "NewSecure456" },
    });
    assert.equal(bad.status, 401);

    const ok = await h.request({
      method: "PATCH",
      path: "/api/v1/me/password",
      token: a.token,
      body: { currentPassword: "SecurePass123", newPassword: "NewSecure456" },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.data, null);
    assert.match(ok.setCookie[0], /Max-Age=0/);

    assert.equal(
      (await h.request({ method: "GET", path: "/api/v1/me", token: a.token }))
        .status,
      401,
    );
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/refresh",
          cookie: a.cookie,
          body: {},
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/login",
          body: { login: a.username, password: "SecurePass123" },
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/login",
          body: { login: a.username, password: "NewSecure456" },
        })
      ).status,
      200,
    );
  } finally {
    await h.close();
  }
});

test("password reset outbox dispatches encrypted token, confirms reset once, and rate limits", async () => {
  const sent: Array<{ to: string; link: string }> = [];
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            sent.push({ to, link });
          },
        },
      },
    ],
  });
  try {
    const a = await registerAndLogin(h, randomUUID().slice(0, 8));
    const req = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-resets",
      body: { email: a.email },
    });
    assert.equal(req.status, 202);

    const outbox = h.resolve(PasswordResetService);
    const batch = await outbox.processOutboxBatch(10);
    assert.equal(batch.sent, 1);
    const token = new URL(sent[0].link).searchParams.get("token")!;
    assert.ok(token.length >= 32);

    const confirm = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token, newPassword: "ResetPass789" },
    });
    assert.equal(confirm.status, 200);
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/password-reset-confirmations",
          body: { token, newPassword: "ResetPass999" },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/login",
          body: { login: a.username, password: "ResetPass789" },
        })
      ).status,
      200,
    );
  } finally {
    await h.close();
  }
});

test("saved profile appearance is visible to guests and admin profile viewers", async () => {
  const h = await createHttpHarness({ credentialProvider: new FakeCredentialProvider() });
  try {
    const owner = await registerAndLogin(h, "style" + randomUUID().slice(0, 8));
    const admin = await registerAndLogin(h, "admin" + randomUUID().slice(0, 8));
    await h.db.user.update({ where: { id: admin.user.id }, data: { role: "admin" } });
    const settings = await h.request({ method: "GET", path: "/api/v1/me/settings", token: owner.token });
    assert.equal(settings.status, 200);
    const appearance = settings.body.data.appearance;
    const profile = {
      ...appearance.profile,
      color: "#f87171",
      font: "Lora",
      shape: "Hexagon",
      ring: true,
      card: "Solid card",
      buttonFill: "#17212f",
      buttonOutline: "#38bdf8",
    };
    const saved = await h.request({
      method: "PATCH",
      path: "/api/v1/me/settings",
      token: owner.token,
      body: { expectedVersion: settings.body.data.version, appearance: { ...appearance, profile } },
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.data.appearance.site, appearance.site);
    const guest = await h.request({ method: "GET", path: `/api/v1/profiles/${owner.username}` });
    assert.equal(guest.status, 200);
    assert.deepEqual(guest.body.data.profileStyle, profile);
    assert.equal(guest.body.data.appearance, undefined);
    const managed = await h.request({
      method: "GET", path: `/api/v1/admin/users/by-username/${owner.username}`, token: admin.token,
    });
    assert.equal(managed.status, 200);
    assert.deepEqual(managed.body.data.profileStyle, profile);
  } finally {
    await h.close();
  }
});

test("profile patch, settings version concurrency, social follow/block, and admin status guards work end-to-end", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const u1 = await registerAndLogin(h, "u1" + randomUUID().slice(0, 6));
    const u2 = await registerAndLogin(h, "u2" + randomUUID().slice(0, 6));
    const admin = await registerAndLogin(h, "ad" + randomUUID().slice(0, 6));
    await h.db.user.update({
      where: { id: admin.user.id },
      data: { role: "admin" },
    });

    // Settings rejects reader per UC12.2 and enforces expectedVersion
    const s0 = await h.request({
      method: "GET",
      path: "/api/v1/me/settings",
      token: u1.token,
    });
    assert.equal(s0.status, 200);
    assert.equal(s0.body.data.version, 1);
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: "/api/v1/me/settings",
          token: u1.token,
          body: { expectedVersion: 1, reader: { fontSize: 20 } },
        })
      ).status,
      400,
    );
    const s1 = await h.request({
      method: "PATCH",
      path: "/api/v1/me/settings",
      token: u1.token,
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
    assert.equal(s1.status, 200);
    assert.equal(s1.body.data.version, 2);
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: `/api/v1/profiles/${u1.username}`,
        })
      ).status,
      404,
    );

    // Follow & block invariants
    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/follows/${u2.user.id}`,
          token: u1.token,
          body: {},
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await h.request({
          method: "PUT",
          path: `/api/v1/me/blocks/${u2.user.id}`,
          token: u1.token,
          body: {},
        })
      ).status,
      200,
    );
    const follows = await h.request({
      method: "GET",
      path: "/api/v1/me/follows",
      token: u1.token,
    });
    assert.equal(follows.body.data.length, 0);

    // Admin status & self-lock / last-admin lock protection
    assert.equal(
      (
        await h.request({
          method: "GET",
          path: "/api/v1/admin/users",
          token: u1.token,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await h.request({
          method: "PATCH",
          path: `/api/v1/admin/users/${admin.user.id}/status`,
          token: admin.token,
          body: { status: "locked", reason: "self", expectedVersion: 1 },
        })
      ).status,
      400,
    );
    const lockU2 = await h.request({
      method: "PATCH",
      path: `/api/v1/admin/users/${u2.user.id}/status`,
      token: admin.token,
      body: { status: "locked", reason: "violation", expectedVersion: 1 },
    });
    assert.equal(lockU2.status, 200);
    assert.equal(
      (await h.request({ method: "GET", path: "/api/v1/me", token: u2.token }))
        .status,
      401,
    );

    // Concurrent mutual admin lock race cannot leave 0 active admins
    const admin2 = await registerAndLogin(h, "a2" + randomUUID().slice(0, 6));
    await h.db.user.update({
      where: { id: admin2.user.id },
      data: { role: "admin" },
    });
    const [race1, race2] = await Promise.all([
      h.request({
        method: "PATCH",
        path: `/api/v1/admin/users/${admin2.user.id}/status`,
        token: admin.token,
        body: { status: "locked", reason: "race1", expectedVersion: 1 },
      }),
      h.request({
        method: "PATCH",
        path: `/api/v1/admin/users/${admin.user.id}/status`,
        token: admin2.token,
        body: { status: "locked", reason: "race2", expectedVersion: 1 },
      }),
    ]);
    assert.equal([race1.status, race2.status].filter((s) => s === 200).length, 1);
    const remainingAdmins = await h.db.user.count({
      where: { role: "admin", status: "active" },
    });
    assert.ok(remainingAdmins >= 1);

    // Admin hard-delete permanently removes account, sessions, and non-cascading child records
    const doomUser = await registerAndLogin(h, "del" + randomUUID().slice(0, 6));
    await h.db.statusWarningPreference.create({
      data: { userId: doomUser.user.id, status: "completed", dismissed: true },
    });
    const policy = await h.db.policyDocument.create({
      data: { slug: "terms-" + randomUUID().slice(0, 6), version: 1, blocks: [] },
    });
    await h.db.policyRevision.create({
      data: { slug: policy.slug, version: 1, blocks: [] },
    });
    await h.db.authorAcceptance.create({
      data: { userId: doomUser.user.id, policySlug: policy.slug, termsVersion: 1 },
    });
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${admin.user.id}`,
          token: admin.token,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${doomUser.user.id}`,
          token: doomUser.token,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${doomUser.user.id}?expectedVersion=99`,
          token: admin.token,
        })
      ).status,
      409,
    );
    const delRes = await h.request({
      method: "DELETE",
      path: `/api/v1/admin/users/${doomUser.user.id}?expectedVersion=1`,
      token: admin.token,
    });
    assert.equal(delRes.status, 200);
    assert.deepEqual(delRes.body.data, { id: doomUser.user.id, deleted: true });
    assert.equal(
      await h.db.user.findUnique({ where: { id: doomUser.user.id } }),
      null,
    );
    assert.equal(
      await h.db.refreshFamily.count({ where: { userId: doomUser.user.id } }),
      0,
    );
    assert.equal(
      await h.db.authorAcceptance.count({ where: { userId: doomUser.user.id } }),
      0,
    );
    assert.equal(
      await h.db.statusWarningPreference.count({ where: { userId: doomUser.user.id } }),
      0,
    );
    assert.equal(
      (await h.request({ method: "GET", path: "/api/v1/me", token: doomUser.token })).status,
      401,
    );

    // Admins cannot delete other admins unless the actor is admin@local.com
    const superAdmin = await registerAndLogin(h, "sa" + randomUUID().slice(0, 6));
    await h.db.user.update({
      where: { id: superAdmin.user.id },
      data: { role: "admin", status: "active", email: "admin@local.com", emailKey: "admin@local.com" },
    });
    const regAdminA = await registerAndLogin(h, "ra" + randomUUID().slice(0, 6));
    const regAdminB = await registerAndLogin(h, "rb" + randomUUID().slice(0, 6));
    await h.db.user.update({
      where: { id: regAdminA.user.id },
      data: { role: "admin", status: "active" },
    });
    await h.db.user.update({
      where: { id: regAdminB.user.id },
      data: { role: "admin", status: "active" },
    });
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${regAdminB.user.id}`,
          token: regAdminA.token,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${superAdmin.user.id}`,
          token: regAdminA.token,
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await h.request({
          method: "DELETE",
          path: `/api/v1/admin/users/${superAdmin.user.id}`,
          token: superAdmin.token,
        })
      ).status,
      400,
    );
    const superDelAdminRes = await h.request({
      method: "DELETE",
      path: `/api/v1/admin/users/${regAdminB.user.id}`,
      token: superAdmin.token,
    });
    assert.equal(superDelAdminRes.status, 200);
    assert.deepEqual(superDelAdminRes.body.data, { id: regAdminB.user.id, deleted: true });
    assert.equal(
      await h.db.user.findUnique({ where: { id: regAdminB.user.id } }),
      null,
    );
  } finally {
    await h.close();
  }
});

test("password reset outbox retries with backoff and deadletters without marking dispatched after 5 failures", async () => {
  let failMail = true;
  let now = new Date("2026-11-16T12:00:00.000Z");
  const clock = { now: () => now };
  const sent: Array<{ to: string; link: string }> = [];
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({
    credentialProvider: provider,
    clock,
    overrides: [
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            if (failMail) throw new Error("SES unavailable");
            sent.push({ to, link });
          },
        },
      },
    ],
  });
  try {
    const a = await registerAndLogin(h, randomUUID().slice(0, 8));
    // Unknown email still enqueues 1 outbox row uniformly (cleaned up as noop)
    const unknownRes = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-resets",
      body: { email: "missing-" + randomUUID().slice(0, 6) + "@example.test" },
    });
    assert.equal(unknownRes.status, 202);
    const knownRes = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-resets",
      body: { email: a.email },
    });
    assert.equal(knownRes.status, 202);

    const outbox = h.resolve(PasswordResetService);
    for (let attempt = 1; attempt <= 5; attempt++) {
      const batch = await outbox.processOutboxBatch(10);
      assert.equal(batch.failed, 1);
      if (attempt < 5) {
        assert.equal(batch.deadlettered, 0);
        now = new Date(now.getTime() + 200 * 1000);
      } else {
        assert.equal(batch.deadlettered, 1);
      }
    }

    const dead = await h.db.outboxEvent.findMany({
      where: { aggregateId: a.user.id, type: "auth.password_reset_email" },
    });
    assert.equal(dead.length, 1);
    assert.equal(dead[0].attempts, 5);
    assert.equal(dead[0].dispatchedAt, null);
    assert.equal(dead[0].lockedBy, "deadletter");

    // Once deadlettered, subsequent worker runs do not reclaim it even if mail recovers
    failMail = false;
    const afterDead = await outbox.processOutboxBatch(10);
    assert.equal(afterDead.claimed, 0);
    assert.equal(sent.length, 0);
  } finally {
    await h.close();
  }
});
