import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MAIL_SENDER_PORT } from "../../src/core/mail/mail.tokens";
import { RateLimiterService } from "../../src/core/rate-limiter/rate-limiter.service";
import { PasswordResetService } from "../../src/features/auth/password-reset.service";

test("sibling token invalidation: password reset invalidates outstanding sibling reset tokens", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  const id = randomUUID().slice(0, 8);
  const username = "sib" + id;
  const email = `${id}@example.test`;

  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: RateLimiterService,
        useValue: { checkLimit: () => ({ allowed: true }) },
      },
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            if (to === email) sentLinks.push(link);
          },
        },
      },
    ],
  });

  try {
    await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });

    // Request two valid reset tokens
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    const outbox = h.resolve(PasswordResetService);
    await outbox.processOutboxBatch(50);
    assert.equal(sentLinks.length, 2);

    const token1 = new URL(sentLinks[0]).searchParams.get("token")!;
    const token2 = new URL(sentLinks[1]).searchParams.get("token")!;

    // Confirm with Token 1
    const res1 = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token1, newPassword: "NewPasswordFromToken1" },
    });
    assert.equal(res1.status, 200);

    // DELIVERABLE 3 ASSERTION: Token 2 is now invalidated
    const res2 = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token2, newPassword: "AttackerAttemptWithToken2" },
    });
    assert.equal(res2.status, 400, "Sibling token must be invalidated and rejected with 400");
  } finally {
    await h.close();
  }
});

test("sibling token invalidation: authenticated password change invalidates outstanding reset tokens", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  const id = randomUUID().slice(0, 8);
  const username = "pwch" + id;
  const email = `${id}@example.test`;

  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: RateLimiterService,
        useValue: { checkLimit: () => ({ allowed: true }) },
      },
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            if (to === email) sentLinks.push(link);
          },
        },
      },
    ],
  });

  try {
    await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });

    // Request reset token
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    const outbox = h.resolve(PasswordResetService);
    await outbox.processOutboxBatch(10);
    assert.equal(sentLinks.length, 1);
    const token1 = new URL(sentLinks[0]).searchParams.get("token")!;

    // Log in and change password via PATCH /api/v1/me/password
    const login = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: username, password: "InitialPassword123" },
    });
    assert.equal(login.status, 200);
    const accessToken = login.body.data.accessToken;

    const changeRes = await h.request({
      method: "PATCH",
      path: "/api/v1/me/password",
      token: accessToken,
      body: { currentPassword: "InitialPassword123", newPassword: "NewPasswordViaMe123" },
    });
    assert.equal(changeRes.status, 200);

    // DELIVERABLE 3 ASSERTION: Reset token issued before changePassword must now be rejected
    const resetRes = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token1, newPassword: "AttackerAttemptWithPreChangeToken1" },
    });
    assert.equal(resetRes.status, 400, "Reset token must be invalidated by password change");
  } finally {
    await h.close();
  }
});

test("sibling token invalidation: token requested after password change remains valid", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  const id = randomUUID().slice(0, 8);
  const username = "postpw" + id;
  const email = `${id}@example.test`;

  const h = await createHttpHarness({
    credentialProvider: provider,
    overrides: [
      {
        provide: RateLimiterService,
        useValue: { checkLimit: () => ({ allowed: true }) },
      },
      {
        provide: MAIL_SENDER_PORT,
        useValue: {
          sendPasswordResetEmail: async (to: string, link: string) => {
            if (to === email) sentLinks.push(link);
          },
        },
      },
    ],
  });

  try {
    await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });

    // 1. User logs in and changes password
    const login = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: username, password: "InitialPassword123" },
    });
    const accessToken = login.body.data.accessToken;

    const changeRes = await h.request({
      method: "PATCH",
      path: "/api/v1/me/password",
      token: accessToken,
      body: { currentPassword: "InitialPassword123", newPassword: "NewPasswordViaMe123" },
    });
    assert.equal(changeRes.status, 200);

    // 2. User subsequently requests a fresh reset token AFTER the password change
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    const outbox = h.resolve(PasswordResetService);
    await outbox.processOutboxBatch(10);
    assert.equal(sentLinks.length, 1);
    const freshToken = new URL(sentLinks[0]).searchParams.get("token")!;

    // 3. Fresh token must succeed
    const resetRes = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: freshToken, newPassword: "FreshPasswordAfterChange123" },
    });
    assert.equal(resetRes.status, 200, "Token issued after password change must succeed");
  } finally {
    await h.close();
  }
});
