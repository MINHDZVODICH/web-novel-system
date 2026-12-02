import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
const input = () => {
  const id = randomUUID().slice(0, 8);
  return {
    username: "reader" + id,
    email: `${id}@example.test`,
    password: "SecurePass123",
  };
};

test("registration finalizes ready identity only after credential provisioning, without login", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const r = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(r.status, 201);
    assert.equal(r.body.data.role, "member");
    assert.equal(r.body.data.accessToken, undefined);
    assert.equal(r.setCookie.length, 0);
    const u = await h.db.user.findUniqueOrThrow({
      where: { id: r.body.data.id },
    });
    assert.equal(u.identityState, "ready");
    assert.equal(u.emailVerified, false);
    assert.equal(u.cognitoSubject, provider.records.get(u.id)?.subject);
    assert.equal(provider.passwordWrites, 1);
  } finally {
    await h.close();
  }
});
test("repeated registration never replaces an existing password", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const first = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(first.status, 201);
    const again = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "Different456" },
    });
    assert.equal(again.status, 409);
    assert.equal(provider.passwordWrites, 1);
    assert.equal(
      provider.records.get(first.body.data.id)?.password,
      data.password,
    );
  } finally {
    await h.close();
  }
});
test("ambiguous password write resumes only by proving the already-set password", async () => {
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
    const user = await h.db.user.findUniqueOrThrow({
      where: { usernameKey: data.username.toLowerCase() },
    });
    assert.equal(user.identityState, "provisioning");
    const wrong = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: "WrongPassword456" },
    });
    assert.equal(wrong.status, 503);
    assert.equal(provider.passwordWrites, 1);
    const fixed = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(fixed.status, 201);
    assert.equal(fixed.body.data.id, user.id);
    assert.equal(provider.passwordWrites, 1);
  } finally {
    await h.close();
  }
});
test("create timeout before password recovers on retry with same account details", async () => {
  const provider = new FakeCredentialProvider();
  provider.failAfterCreate = true;
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    assert.equal(
      (
        await h.request({
          method: "POST",
          path: "/api/v1/auth/register",
          body: data,
        })
      ).status,
      503,
    );
    const retry = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(retry.status, 201);
    assert.equal(provider.passwordWrites, 1);
  } finally {
    await h.close();
  }
});
test("generation change after provider authentication prevents issuing a session", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const register = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(register.status, 201);
    provider.afterAuthenticate = async () => {
      await h.db.user.update({
        where: { id: register.body.data.id },
        data: { credentialGeneration: { increment: 1 } },
      });
    };
    const result = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: data.username, password: data.password },
    });
    assert.equal(result.status, 401);
    assert.equal(
      await h.db.refreshFamily.count({
        where: { userId: register.body.data.id },
      }),
      0,
    );
  } finally {
    await h.close();
  }
});
test("invalid credentials remain generic and registration validates password without trimming", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const invalid = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { ...data, password: " SecurePass123" },
    });
    assert.equal(invalid.status, 400);
    assert.equal(provider.createCalls, 0);
    const noUser = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: "unknown" + randomUUID(), password: "Unknown123" },
    });
    assert.equal(noUser.status, 401);
    assert.equal(noUser.body.error.message, "Invalid username or password.");
  } finally {
    await h.close();
  }
});
test("username and normalized email resolve to the same immutable credential identity", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const created = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(created.status, 201);
    const before = provider.authenticatedIds.length;
    for (const login of [
      data.username.toUpperCase(),
      " " + data.email.toUpperCase() + " ",
    ])
      await h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: { login, password: data.password },
      });
    assert.deepEqual(provider.authenticatedIds.slice(before), [
      created.body.data.id,
      created.body.data.id,
    ]);
  } finally {
    await h.close();
  }
});
test("locked account returns 403 on valid password and 401 on wrong password", async () => {
  const provider = new FakeCredentialProvider(),
    h = await createHttpHarness({ credentialProvider: provider });
  try {
    const data = input();
    const created = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: data,
    });
    assert.equal(created.status, 201);
    await h.db.user.update({
      where: { id: created.body.data.id },
      data: { status: "locked" },
    });

    const wrongPwd = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: data.email, password: "WrongPassword123" },
    });
    assert.equal(wrongPwd.status, 401);
    assert.equal(wrongPwd.body.error.message, "Invalid username or password.");

    const rightPwd = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: data.email, password: data.password },
    });
    assert.equal(rightPwd.status, 403);
    assert.equal(rightPwd.body.error.code, "AUTH_403");
    assert.equal(
      rightPwd.body.error.message,
      "This account has been locked. Please contact an administrator.",
    );
  } finally {
    await h.close();
  }
});
