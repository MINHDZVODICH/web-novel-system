import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionFixture } from "../helpers/session-fixture";

test("cookie persists across browser sessions without exposing refresh token in response body", async () => {
  const f = await createSessionFixture();
  try {
    assert.match(f.setCookie[0], /HttpOnly/);
    assert.match(f.setCookie[0], /SameSite=Lax/);
    assert.match(f.setCookie[0], /Path=\/api\/v1\/auth/);
    assert.match(f.setCookie[0], /Max-Age=2592000/);
    assert.match(f.setCookie[0], /Expires=/);
    assert.doesNotMatch(f.setCookie[0], /Domain=/);
    assert.equal(f.session.refreshToken, undefined);
  } finally {
    await f.h.close();
  }
});

test("cookie mutations reject wrong or missing Origin and non-JSON bodies", async () => {
  const f = await createSessionFixture();
  try {
    for (const origin of ["https://untrusted.example", ""]) {
      const r = await f.h.request({
        method: "POST",
        path: "/api/v1/auth/refresh",
        cookie: f.cookie,
        body: {},
        headers: { Origin: origin },
      });
      assert.equal(r.status, 403);
    }
    const malformed = await fetch(f.h.baseUrl + "/api/v1/auth/refresh", {
      method: "POST",
      headers: {
        Origin: "http://127.0.0.1:3001",
        "Content-Type": "text/plain",
        Cookie: f.cookie,
      },
      body: "{}",
    });
    assert.equal(malformed.status, 400);
  } finally {
    await f.h.close();
  }
});

test("production cookie policy requires Secure and uses its distinct host cookie name", async () => {
  const { CookiePolicy } =
    await import("../../src/features/auth/cookie-policy");
  const { loadConfig } = await import("../../src/config/env");
  const config = { ...loadConfig(process.env), nodeEnv: "production" };
  const cookies: string[] = [];
  const policy = new CookiePolicy(config, {
    now: () => new Date("2026-11-11T00:00:00Z"),
  });
  policy.set(
    { append: (_name: string, value: string) => cookies.push(value) },
    {
      refreshToken: "opaque-test-value",
      familyExpiresAt: new Date("2026-12-11T00:00:00Z"),
    },
  );
  assert.match(cookies[0], /^__Secure-refresh=/);
  assert.match(cookies[0], /; Secure/);
  assert.doesNotMatch(cookies[0], /Domain=/);
});

test("googleOAuth allows HTTPS production origins and loopback dev, while rejecting insecure production origins", async () => {
  const { loadConfig } = await import("../../src/config/env");
  const baseEnv = {
    DATABASE_URL: "postgresql://user:pass@localhost/novelverse_test",
    JWT_SIGNING_KEY: "test-signing-key-at-least-32-characters-long",
    RESET_TOKEN_OUTBOX_KEY: "a".repeat(64),
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
  };
  const prodHttps = loadConfig({
    ...baseEnv,
    NODE_ENV: "production",
    WEB_ORIGIN: "https://example.cloudfront.net",
  });
  assert.deepEqual(prodHttps.googleOAuth, {
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
  });

  const prodHttp = loadConfig({
    ...baseEnv,
    NODE_ENV: "production",
    WEB_ORIGIN: "http://example.cloudfront.net",
  });
  assert.equal(prodHttp.googleOAuth, undefined);

  const devLoopback = loadConfig({
    ...baseEnv,
    NODE_ENV: "development",
    WEB_ORIGIN: "http://127.0.0.1:3001",
  });
  assert.deepEqual(devLoopback.googleOAuth, {
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
  });
});
