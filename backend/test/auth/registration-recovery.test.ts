import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { CredentialProviderError } from "../../src/core/identity/credential-provider";
import { DatabaseService } from "../../src/core/database/database.service";
import { IDENTITY_READER } from "../../src/shared/contracts/auth";

const input = () => {
  const id = randomUUID().slice(0, 8);
  return {
    username: "recov" + id,
    email: `${id}@example.test`,
    password: "SecurePass123",
  };
};

test("registration recovery: failure before provider create recovers on retry", async () => {
  const provider = new FakeCredentialProvider();
  let failFirstCreate = true;
  const origCreate = provider.createUser.bind(provider);
  provider.createUser = async (id: string) => {
    if (failFirstCreate) {
      failFirstCreate = false;
      throw new CredentialProviderError("unavailable", "Simulated pre-create network drop");
    }
    return origCreate(id);
  };

  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(first.status, 503);

    // Verify user is in provisioning state
    const userPre = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPre.identityState, "provisioning");

    // Retry with same data
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(retry.status, 201, "Retry must recover and return 201");
    assert.equal(retry.body.data.id, userPre.id);

    const userPost = await h.db.user.findUniqueOrThrow({ where: { id: userPre.id } });
    assert.equal(userPost.identityState, "ready");
    assert.ok(userPost.cognitoSubject);
    assert.equal(provider.passwordWrites, 1);
  } finally {
    await h.close();
  }
});

test("registration recovery: failure after create before initial password recovers on retry", async () => {
  const provider = new FakeCredentialProvider();
  provider.failAfterCreate = true;

  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(first.status, 503);

    const userPre = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPre.identityState, "provisioning");
    assert.equal(provider.passwordWrites, 0, "No password write attempted yet");

    // Retry with same account details
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(retry.status, 201, "Retry must recover after create timeout and return 201");
    assert.equal(retry.body.data.id, userPre.id);

    const userPost = await h.db.user.findUniqueOrThrow({ where: { id: userPre.id } });
    assert.equal(userPost.identityState, "ready");
    assert.equal(provider.passwordWrites, 1, "Password written on successful recovery");
  } finally {
    await h.close();
  }
});

test("registration recovery: provider already_exists handled securely without password overwrite", async () => {
  const provider = new FakeCredentialProvider();
  provider.failAfterPassword = true;

  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(first.status, 503);
    assert.equal(provider.passwordWrites, 1);

    // Unauthenticated retry with different password must NOT overwrite established password
    const wrong = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "AttackerDifferentPassword999" },
    });
    assert.equal(wrong.status, 503);
    assert.equal(provider.passwordWrites, 1, "Must NOT overwrite password on unauthenticated retry");

    // Retry with original password proves knowledge and completes recovery
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(retry.status, 201);
    assert.equal(provider.passwordWrites, 1);

    const userPost = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPost.identityState, "ready");
  } finally {
    await h.close();
  }
});

test("deterministic concurrent registration with different passwords rejects competing write with 409 and prevents password overwrite", async () => {
  const provider = new FakeCredentialProvider();
  let pauseFirstSetPassword: (() => void) | null = null;
  let hookPassword = false;
  const origSetPassword = provider.setPassword.bind(provider);
  provider.setPassword = async (id: string, pass: string) => {
    if (hookPassword) {
      hookPassword = false;
      await new Promise<void>((resolve) => {
        pauseFirstSetPassword = resolve;
      });
    }
    return origSetPassword(id, pass);
  };

  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    hookPassword = true;

    // Start request 1 with Password123, paused during setPassword
    const req1Promise = h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "FirstPassword123" },
    });

    // Wait until Request 1 has claimed the operation
    for (let i = 0; i < 50; i++) {
      const u = await h.db.user.findUnique({
        where: { usernameKey: data.username.toLowerCase() },
      });
      if (u?.credentialState === "changing") break;
      await new Promise((r) => setTimeout(r, 20));
    }

    // Competing request 2 arrives concurrently with a DIFFERENT password
    const req2Res = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "AttackerCompetingPassword999" },
    });

    // Request 2 MUST be rejected with 409 conflict
    assert.equal(req2Res.status, 409, "Competing concurrent registration must return 409");
    assert.equal(req2Res.body?.error?.code, "AUTH_409");

    // Release Request 1 to complete
    if (pauseFirstSetPassword) (pauseFirstSetPassword as () => void)();
    const req1Res = await req1Promise;
    assert.equal(req1Res.status, 201);

    // Verify provider password was NOT overwritten by Request 2
    const record = provider.records.get(req1Res.body.data.id);
    assert.equal(record?.password, "FirstPassword123", "Provider password must remain Request 1's password");
  } finally {
    if (pauseFirstSetPassword) (pauseFirstSetPassword as () => void)();
    await h.close();
  }
});

test("before-initial-write definite failure (unavailable) recovers on retry with same account details", async () => {
  const provider = new FakeCredentialProvider();
  let failInitialPassword = true;
  let sawWriteAheadPasswordSent = false;
  const origSetPassword = provider.setPassword.bind(provider);

  const h = await createHttpHarness({ credentialProvider: provider });
  provider.setPassword = async (id: string, pass: string) => {
    if (failInitialPassword) {
      failInitialPassword = false;
      // Assert write-ahead: phase is persisted as 'password_sent' before external provider call
      const opInFlight = await h.db.credentialOperation.findFirst({
        where: { userId: id, state: { in: ["pending", "ambiguous"] } },
      });
      if (opInFlight?.phase === "password_sent") {
        sawWriteAheadPasswordSent = true;
      }
      throw new CredentialProviderError("unavailable", "Simulated definite network failure before write");
    }
    return origSetPassword(id, pass);
  };

  try {
    const data = input();
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(first.status, 503);
    assert.equal(sawWriteAheadPasswordSent, true, "Write-ahead phase=password_sent must be recorded before external write");

    // Verify user is in provisioning state and operation phase was rolled back to reserved
    const userPre = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPre.identityState, "provisioning");
    const opPre = await h.db.credentialOperation.findFirst({
      where: { userId: userPre.id, state: { in: ["pending", "ambiguous"] } },
    });
    assert.equal(opPre?.phase, "reserved", "Operation phase must be rolled back to reserved on pre-write failure");

    // Retry must successfully recover and finalize
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(retry.status, 201, "Retry must recover after pre-write failure");
    assert.equal(retry.body.data.id, userPre.id);

    const userPost = await h.db.user.findUniqueOrThrow({ where: { id: userPre.id } });
    assert.equal(userPost.identityState, "ready");
    assert.equal(provider.passwordWrites, 1);
  } finally {
    await h.close();
  }
});

test("unknown-outcome late initial-write rejects unauthenticated overwrite with different password and recovers with same password", async () => {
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
      throw new CredentialProviderError("ambiguous", "Simulated provider write timeout");
    }
    return origSetPassword(id, pass);
  };

  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    failTimeout = true;

    // Initial registration times out during setInitialPassword
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "OriginalSecretPassword123" },
    });
    assert.equal(first.status, 503);

    // Competing attempt with DIFFERENT password must NOT overwrite
    const attacker = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "AttackerDifferentPassword999" },
    });
    assert.equal(attacker.status, 503, "Unauthenticated retry with different password must return 503");

    // Deferred write completes remotely on provider
    assert.ok(deferredWrite, "Deferred write exists");
    deferredWrite();

    // Legitimate retry with original password proves knowledge and finalizes
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "OriginalSecretPassword123" },
    });
    assert.equal(retry.status, 201, "Legitimate retry with matching password must recover to 201");

    const userPost = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPost.identityState, "ready");
    const record = provider.records.get(userPost.id);
    assert.equal(record?.password, "OriginalSecretPassword123", "Provider credentials must remain original password");
  } finally {
    await h.close();
  }
});

test("pause failure finalization and start competing retry with DIFFERENT password; no second provider write", async () => {
  const provider = new FakeCredentialProvider();
  let pauseFailureFinalization: (() => void) | null = null;
  let hookFailureFinalization = false;

  const h = await createHttpHarness({ credentialProvider: provider });
  const db = h.resolve<DatabaseService>(DatabaseService);
  const origTx = db.transaction.bind(db);

  // Hook db.transaction to pause during the catch failure finalization transaction
  db.transaction = async (fn: any) => {
    if (hookFailureFinalization) {
      hookFailureFinalization = false;
      await new Promise<void>((resolve) => {
        pauseFailureFinalization = resolve;
      });
    }
    return origTx(fn);
  };

  const origSetPassword = provider.setPassword.bind(provider);
  provider.setPassword = async (id: string, pass: string) => {
    hookFailureFinalization = true;
    await origSetPassword(id, pass);
    throw new CredentialProviderError("ambiguous", "Simulated timeout during setPassword");
  };

  try {
    const data = input();

    // Request 1 starts with OriginalPassword123
    const req1Promise = h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "OriginalPassword123" },
    });

    // Wait until Request 1 is paused in failure finalization (catch block)
    for (let i = 0; i < 50; i++) {
      if (pauseFailureFinalization) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.ok(pauseFailureFinalization, "Failure finalization must be paused in catch block");

    // Verify user credentialState is still 'changing' in DB
    const userMid = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userMid.credentialState, "changing", "Credential state must remain 'changing' while finalizing failure");

    // Competing request 2 arrives concurrently with a DIFFERENT password
    const req2Res = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "AttackerDifferentPassword999" },
    });

    // Request 2 MUST be rejected with 409 conflict
    assert.equal(req2Res.status, 409, "Competing retry during failure finalization must be rejected with 409");
    assert.equal(req2Res.body?.error?.code, "AUTH_409");

    // Release Request 1 failure finalization to complete
    (pauseFailureFinalization as () => void)();
    const req1Res = await req1Promise;
    assert.equal(req1Res.status, 503);

    // Verify no second provider write occurred
    assert.equal(provider.passwordWrites, 1, "No second provider write from competing retry");
    const record = provider.records.get(userMid.id);
    assert.equal(record?.password, "OriginalPassword123", "Provider password must remain Request 1's password");
  } finally {
    if (pauseFailureFinalization) (pauseFailureFinalization as () => void)();
    await h.close();
  }
});

test("successful provider set then inject DB failure when saving phase/finalization, later retry cannot overwrite", async () => {
  const provider = new FakeCredentialProvider();
  let injectDbFailure = false;

  const h = await createHttpHarness({ credentialProvider: provider });
  const db = h.resolve<DatabaseService>(DatabaseService);
  const origTx = db.transaction.bind(db);

  // Hook db.transaction to inject DB failure on the finalization transaction (after setInitialPassword and authenticate)
  db.transaction = async (fn: any) => {
    if (injectDbFailure) {
      injectDbFailure = false;
      throw new Error("Simulated database connection failure during finalization transaction");
    }
    return origTx(fn);
  };

  const origSetPassword = provider.setPassword.bind(provider);
  provider.setPassword = async (id: string, pass: string) => {
    const res = await origSetPassword(id, pass);
    // Provider set successfully wrote password; now arm DB failure on the upcoming finalization transaction
    injectDbFailure = true;
    return res;
  };

  try {
    const data = input();

    // Initial registration: provider sets password, then DB fails on finalization
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "OriginalSecretPassword123" },
    });
    assert.equal(first.status, 503, "Request must fail with 503 due to DB finalization failure");
    assert.equal(provider.passwordWrites, 1, "Password was written to provider once");

    // Verify DB state: because phase was written ahead as password_sent BEFORE provider call,
    // and DB failure occurred after provider write, catch must NOT revert to reserved!
    const userPre = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPre.identityState, "provisioning");
    assert.equal(userPre.credentialState, "ready");
    const opPre = await h.db.credentialOperation.findFirst({
      where: { userId: userPre.id, state: { in: ["pending", "ambiguous"] } },
    });
    assert.equal(opPre?.phase, "password_sent", "Operation phase must remain 'password_sent', never reverted to reserved");

    // Competing attempt with DIFFERENT password tries to overwrite
    const attacker = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "AttackerDifferentPassword999" },
    });
    assert.equal(attacker.status, 503, "Unauthenticated retry with different password must fail with 503");
    assert.equal(provider.passwordWrites, 1, "Attacker MUST NOT trigger a second provider password write");

    // Legitimate retry with original password proves knowledge and finalizes
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "OriginalSecretPassword123" },
    });
    assert.equal(retry.status, 201, "Legitimate retry with matching password must recover to 201");
    assert.equal(provider.passwordWrites, 1, "Legitimate retry authenticates without second write");

    const userPost = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(userPost.identityState, "ready");
    const record = provider.records.get(userPost.id);
    assert.equal(record?.password, "OriginalSecretPassword123", "Provider credentials must remain original password");
  } finally {
    await h.close();
  }
});

test("response mapping failure in getAuthUser after finalization does not regress ready credentials", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  const usersReader = h.resolve<any>(IDENTITY_READER);
  let failGetAuthUser = true;
  const origGetAuthUser = usersReader.getAuthUser.bind(usersReader);
  usersReader.getAuthUser = async (id: string) => {
    if (failGetAuthUser) {
      failGetAuthUser = false;
      throw new Error("Simulated response mapping failure in getAuthUser");
    }
    return origGetAuthUser(id);
  };

  try {
    const data = input();
    const res = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(res.status, 503);

    // Verify credentials and identity remained 'ready' (NOT regressed)
    const user = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(user.identityState, "ready", "Identity state must remain ready");
    assert.equal(user.credentialState, "ready", "Credential state must remain ready");
    const op = await h.db.credentialOperation.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal(op?.state, "completed", "Credential operation must remain completed");
    assert.equal(op?.phase, "verified", "Credential operation phase must remain verified");
  } finally {
    await h.close();
  }
});
