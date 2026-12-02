import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { MAIL_SENDER_PORT } from "../../src/core/mail/mail.tokens";
import { RateLimiterService } from "../../src/core/rate-limiter/rate-limiter.service";
import { PasswordResetService } from "../../src/features/auth/password-reset.service";
import { CredentialProviderError } from "../../src/core/identity/credential-provider";

test("concurrent reset with distinct valid tokens returns 409 conflict, leaves loser unconsumed, no second provider write", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  let delayToken1Write: (() => void) | null = null;
  let hookSetPassword = false;
  const originalSetPassword = provider.setPassword.bind(provider);

  provider.setPassword = async (id: string, pass: string) => {
    if (hookSetPassword) {
      hookSetPassword = false;
      await new Promise<void>((resolve) => {
        delayToken1Write = resolve;
      });
    }
    return originalSetPassword(id, pass);
  };

  const id = randomUUID().slice(0, 8);
  const username = "cres" + id;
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
    const reg = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });
    assert.equal(reg.status, 201);
    const userId = reg.body.data.id;

    // Issue two distinct valid reset tokens
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    const outbox = h.resolve(PasswordResetService);
    await outbox.processOutboxBatch(10);
    assert.equal(sentLinks.length, 2);

    const token1 = new URL(sentLinks[0]).searchParams.get("token")!;
    const token2 = new URL(sentLinks[1]).searchParams.get("token")!;

    // Start confirmReset with Token 1, paused inside setPassword
    hookSetPassword = true;
    const confirmPromise1 = h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token1, newPassword: "NewPassword1FromToken1" },
    });

    for (let i = 0; i < 50; i++) {
      const u = await h.db.user.findUnique({ where: { id: userId } });
      if (u?.credentialState === "changing") break;
      await new Promise((r) => setTimeout(r, 20));
    }

    const initialWrites = provider.passwordWrites;

    // Token 2 arrives concurrently while Token 1 is in-flight
    const confirmRes2 = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token2, newPassword: "NewPassword2FromToken2" },
    });

    // DELIVERABLE 2 ASSERTION: Must return 409 conflict, NOT 503
    assert.equal(confirmRes2.status, 409, "Concurrent reset must return 409 AUTH_409");
    assert.equal(confirmRes2.body?.error?.code, "AUTH_409");

    // Loser token must remain unconsumed: claimed_at is NULL, used_at is NULL
    const [token2Row] = await h.db.$queryRaw<Array<{ claimed_at: Date | null; used_at: Date | null }>>`
      SELECT claimed_at, used_at FROM password_reset_tokens WHERE id = (
        SELECT id FROM password_reset_tokens WHERE user_id = ${userId}::uuid ORDER BY created_at DESC LIMIT 1
      )
    `;
    assert.equal(token2Row.claimed_at, null, "Loser token claimed_at must be rolled back to NULL");
    assert.equal(token2Row.used_at, null, "Loser token used_at must remain NULL");

    // No second provider write occurred
    assert.equal(provider.passwordWrites, initialWrites, "No second provider write during concurrent collision");

    // Release Token 1 and ensure it completes
    if (delayToken1Write) (delayToken1Write as () => void)();
    const confirmRes1 = await confirmPromise1;
    assert.equal(confirmRes1.status, 200, "Token 1 finished successfully");
  } finally {
    if (delayToken1Write) (delayToken1Write as () => void)();
    await h.close();
  }
});

test("ambiguous credential write fails closed: subsequent reset is rejected, preserving unique slot and preventing stale overwrite", async () => {
  const sentLinks: string[] = [];
  const provider = new FakeCredentialProvider();
  let failTimeout = false;
  let deferredWrite: (() => void) | null = null;
  const origSetPassword = provider.setPassword.bind(provider);
  provider.setPassword = async (id: string, pass: string) => {
    if (failTimeout) {
      failTimeout = false;
      deferredWrite = () => {
        provider.records.get(id)!.password = pass;
      };
      throw new CredentialProviderError(
        "ambiguous",
        "Simulated provider write timeout with deferred side effect",
      );
    }
    return origSetPassword(id, pass);
  };

  const id = randomUUID().slice(0, 8);
  const username = "recon" + id;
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
    const reg = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password: "InitialPassword123" },
    });
    assert.equal(reg.status, 201);
    const userId = reg.body.data.id;

    // Issue reset token
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    const outbox = h.resolve(PasswordResetService);
    await outbox.processOutboxBatch(10);
    assert.equal(sentLinks.length, 1);
    const token1 = new URL(sentLinks[0]).searchParams.get("token")!;

    // Token 1 fails with provider timeout, leaving account in reconcile / ambiguous
    failTimeout = true;
    const res1 = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token1, newPassword: "TimeoutPassword123" },
    });
    assert.equal(res1.status, 503);

    const userInRecon = await h.db.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(userInRecon.credentialState, "reconcile");
    const opAmbiguous = await h.db.credentialOperation.findFirst({
      where: { userId, state: "ambiguous" },
    });
    assert.ok(opAmbiguous, "Operation recorded as ambiguous");

    // Issue a NEW reset token
    sentLinks.length = 0;
    await h.request({ method: "POST", path: "/api/v1/auth/password-resets", body: { email } });
    await outbox.processOutboxBatch(10);
    assert.equal(sentLinks.length, 1);
    const token2 = new URL(sentLinks[0]).searchParams.get("token")!;

    // DELIVERABLE 2 FAIL-CLOSED ASSERTION:
    // Without remote cancellation proof, automated recovery cannot safely supersede ambiguous state.
    // Subsequent reset MUST be rejected with 409 AUTH_409 to preserve unique slot and fail-closed state.
    const res2 = await h.request({
      method: "POST",
      path: "/api/v1/auth/password-reset-confirmations",
      body: { token: token2, newPassword: "CompetingPassword456" },
    });
    assert.equal(res2.status, 409, "Subsequent reset must fail-closed with 409");
    assert.equal(res2.body?.error?.code, "AUTH_409");

    // Verify unique slot is preserved: operation remains ambiguous
    const opStillAmbiguous = await h.db.credentialOperation.findUnique({
      where: { id: opAmbiguous!.id },
    });
    assert.equal(opStillAmbiguous?.state, "ambiguous", "Ambiguous operation slot remains preserved in DB");

    // Release old deferred write
    assert.ok(deferredWrite, "Deferred write callback exists");
    deferredWrite();

    // Verify no ready account authenticates stale credentials:
    // 1. Account state remains reconcile (not ready)
    const userFinal = await h.db.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(userFinal.credentialState, "reconcile", "User remains in reconcile state");

    // 2. Login is refused for both passwords because account is in reconcile state
    const loginOld = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: username, password: "TimeoutPassword123" },
    });
    assert.equal(loginOld.status, 401, "Login refused while account is in reconcile state");

    const loginNew = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: username, password: "CompetingPassword456" },
    });
    assert.equal(loginNew.status, 401, "Login refused for unapplied competing password");
  } finally {
    await h.close();
  }
});
