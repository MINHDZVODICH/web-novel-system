import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { hashPassword, verifyPassword } from "../../src/core/identity/postgres-credential-provider";
import { createHttpHarness } from "../helpers/http-harness";
import { MAIL_SENDER_PORT } from "../../src/core/mail/mail.tokens";
import { PasswordResetService } from "../../src/features/auth/password-reset.service";

test("password hashes are salted and verify only the original password", async () => {
  const password = "TestPassword123";
  const first = await hashPassword(password);
  assert.notEqual(first, await hashPassword(password));
  assert.ok(!first.includes(password));
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("OtherPassword456", first), false);
  assert.equal(await verifyPassword(password, "invalid"), false);
});

test("registration, login, password change and reset work with PostgreSQL", {
  skip: !process.env.TEST_DATABASE_URL,
}, async () => {
  const username = "reader" + randomUUID().slice(0, 8);
  const email = username + "@example.test";
  let resetLink = "";
  const h = await createHttpHarness({
    overrides: [{
      provide: MAIL_SENDER_PORT,
      useValue: {
        sendPasswordResetEmail: async (to: string, link: string) => {
          if (to === email) resetLink = link;
        },
      },
    }],
  });
  try {
    const password = "PostgresTest123";
    const newPassword = "PostgresTest456";
    const post = (path: string, body: unknown) => h.request({ method: "POST", path, body });
    const signup = await post("/api/v1/auth/register", { username, email, password });
    assert.equal(signup.status, 201);
    const userId = signup.body.data.id;
    const [stored] = await h.db.$queryRaw<{ password_hash: string }[]>`
      SELECT password_hash FROM password_credentials WHERE user_id = ${userId}::uuid
    `;
    assert.match(stored.password_hash, /^scrypt-v1:/);
    const login = (value: string) => post("/api/v1/auth/login", { login: email, password: value });
    assert.equal((await login(newPassword)).status, 401);
    const signedIn = await login(password);
    assert.equal(signedIn.status, 200);
    const changed = await h.request({
      method: "PATCH",
      path: "/api/v1/me/password",
      token: signedIn.body.data.accessToken,
      body: { currentPassword: password, newPassword },
    });
    assert.ok([200, 204].includes(changed.status));
    assert.equal((await login(password)).status, 401);
    assert.equal((await login(newPassword)).status, 200);
    assert.equal((await post("/api/v1/auth/password-resets", { email })).status, 202);
    await h.resolve<PasswordResetService>(PasswordResetService).processOutboxBatch(100);
    const token = new URL(resetLink).searchParams.get("token");
    assert.ok(token);
    const resetPassword = "PostgresReset789";
    assert.equal((await post("/api/v1/auth/password-reset-confirmations", {
      token, newPassword: resetPassword,
    })).status, 200);
    assert.equal((await login(newPassword)).status, 401);
    assert.equal((await login(resetPassword)).status, 200);
  } finally {
    await h.close();
  }
});
