import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";

test("signup, login, and logout flow", async ({ page, context }) => {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  if (!testDbUrl) {
    throw new Error("TEST_DATABASE_URL environment variable is required");
  }

  // Safe listener for network failures
  page.on("requestfailed", (req) => {
    try {
      const parsed = new URL(req.url());
      console.log(
        `[REQUEST_FAILED] path=${parsed.pathname} failure=${req.failure()?.errorText}`,
      );
    } catch {
      console.log(`[REQUEST_FAILED] failure=${req.failure()?.errorText}`);
    }
  });

  // Safe listener for page exceptions
  page.on("pageerror", (err) => {
    console.log(`[PAGE_ERROR] ${err.name}: ${err.message}`);
  });

  // Navigate to Signup
  await page.goto("/signup");

  // Perform signup
  const n = Math.random().toString(36).substring(7);
  const username = `user${n}`;
  const email = `${n}@example.test`;

  await page.fill('input[name="username"]', username);
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', "SecurePass123");
  await page.fill('input[name="confirmPassword"]', "SecurePass123");

  const registerResponsePromise = page.waitForResponse(
    (res) => {
      try {
        const parsed = new URL(res.url());
        return parsed.pathname === "/api/v1/auth/register";
      } catch {
        return false;
      }
    },
    { timeout: 15000 },
  );

  await page.click('button[type="submit"]');

  const regResponse = await registerResponsePromise.catch(() => null);
  expect(regResponse).not.toBeNull();
  const regStatus = regResponse!.status();
  const regHeaderId = regResponse!.headers()["x-request-id"] || "none";
  const regBody = await regResponse!.json().catch(() => null);
  const regCode = regBody?.error?.code || null;
  const regRequestId = regHeaderId || regBody?.meta?.requestId || null;
  console.log(
    `[REGISTER_RESPONSE] status=${regStatus} code=${regCode} requestId=${regRequestId}`,
  );

  // Explicitly assert HTTP 201 status for registration
  expect(regStatus).toBe(201);

  // Assert UI feedback message
  await expect(page.locator(".form-feedback")).toContainText(
    "Account created successfully",
  );

  // Query and assert PG state via backend test helper CLI (avoiding frontend TS7016)
  const helperPath = path.resolve(
    __dirname,
    "../../backend/test/helpers/assert-wire-auth-state.ts",
  );
  const backendDir = path.resolve(__dirname, "../../backend");
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", helperPath, username],
    {
      cwd: backendDir,
      encoding: "utf-8",
      env: { ...process.env, TEST_DATABASE_URL: testDbUrl },
    },
  );

  const pgState = JSON.parse(stdout);
  console.log(
    `[PG_USER_STATE] identity_state=${pgState.user.identity_state} credential_state=${pgState.user.credential_state} status=${pgState.user.status}`,
  );
  expect(pgState.user.identity_state).toBe("ready");
  expect(pgState.user.credential_state).toBe("ready");
  expect(pgState.user.status).toBe("active");

  const verifiedOp = pgState.credentialOperations.find(
    (op: any) => op.phase === "verified" && op.state === "completed",
  );
  expect(verifiedOp).toBeDefined();

  // Navigate to Login
  await page.goto("/login");

  // Perform login
  const loginResponsePromise = page.waitForResponse(
    (res) => {
      try {
        const parsed = new URL(res.url());
        return parsed.pathname === "/api/v1/auth/login";
      } catch {
        return false;
      }
    },
    { timeout: 15000 },
  );

  await page.fill('input[name="email"]', username);
  await page.fill('input[name="password"]', "SecurePass123");
  await page.click('button[type="submit"]');

  const loginResponse = await loginResponsePromise.catch(() => null);
  expect(loginResponse).not.toBeNull();
  expect(loginResponse!.status()).toBe(200);

  // Assert logged in
  await expect(page.locator("button.account-trigger")).toBeVisible();

  // Logout and prove server logout response and cookie revocation
  const logoutResponsePromise = page.waitForResponse(
    (res) => {
      try {
        const parsed = new URL(res.url());
        return parsed.pathname === "/api/v1/auth/logout";
      } catch {
        return false;
      }
    },
    { timeout: 10000 },
  );

  // Open the account menu and click logout
  await page.click("button.account-trigger");
  await page.click("button.account-logout");

  const logoutResponse = await logoutResponsePromise.catch(() => null);
  expect(logoutResponse).not.toBeNull();
  expect(logoutResponse!.status()).toBe(200);

  // Assert cookie revocation in browser context
  const cookiesAfterLogout = await context.cookies();
  const refreshCookie = cookiesAfterLogout.find(
    (c) => c.name === "refresh" || c.name === "__Secure-refresh",
  );
  expect(refreshCookie).toBeUndefined();

  // Assert logged out DOM state
  await expect(page.locator('a[href="/login"].login-link')).toBeVisible();
});
