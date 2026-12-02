import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

function runDbHelper(args: string[]): any {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  if (!testDbUrl) {
    throw new Error("TEST_DATABASE_URL environment variable is required");
  }
  const helperPath = path.resolve(
    __dirname,
    "../../backend/test/helpers/assert-wire-auth-state.ts",
  );
  const backendDir = path.resolve(__dirname, "../../backend");
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", helperPath, ...args],
    {
      cwd: backendDir,
      encoding: "utf-8",
      env: { ...process.env, TEST_DATABASE_URL: testDbUrl },
    },
  );
  return JSON.parse(stdout);
}

test.describe("Wire auth password lifecycle and admin flows", () => {
  test("case 1: change password revokes active session, rejects old password, and accepts new password", async ({
    page,
  }) => {
    const suffix = crypto.randomBytes(5).toString("hex");
    const username = `cpwd_${suffix}`;
    const email = `${username}@example.test`;
    const ownedUserIds: string[] = [];

    try {
      // 1. Sign up
      await page.goto("/signup");
      await page.fill('input[name="username"]', username);
      await page.fill('input[name="email"]', email);
      await page.fill('input[name="password"]', "InitialPass123");
      await page.fill('input[name="confirmPassword"]', "InitialPass123");
      const regPromise1 = page.waitForResponse(
        (r) => r.url().includes("/auth/register") && r.status() === 201,
      );
      await page.click('button[type="submit"]');
      const regRes = await regPromise1;
      const regBody = await regRes.json().catch(() => null);
      if (regBody?.data?.id) {
        ownedUserIds.push(regBody.data.id);
      }
      await expect(page.locator(".form-feedback")).toContainText("Account created successfully");

      // 2. Initial state verification in PostgreSQL
      const initialPg = runDbHelper([username]);
      if (initialPg?.user?.id && !ownedUserIds.includes(initialPg.user.id)) {
        ownedUserIds.push(initialPg.user.id);
      }
      expect(initialPg.user.credential_generation).toBe(0);

      // 3. Log in
      await page.goto("/login");
      await page.fill('input[name="email"]', username);
      await page.fill('input[name="password"]', "InitialPass123");
      await page.click('button[type="submit"]');
      await expect(page.locator("button.account-trigger")).toBeVisible();

      // 4. Open account menu and trigger Change Password dialog
      await page.click("button.account-trigger");
      await page.click("button.account-change-password");
      await expect(page.locator("form.member-form")).toBeVisible();

      // 5. Submit wrong current password -> rejected
      await page.fill('input[placeholder="Enter current password"]', "WrongCurrentPass999");
      await page.fill('input[placeholder="At least 8 characters"]', "NextSecurePass456");
      await page.fill('input[placeholder="Re-enter new password"]', "NextSecurePass456");
      await page.click('form.member-form button[type="submit"]');
      await expect(page.locator("form.member-form .field-error")).toContainText(
        "Current password is incorrect.",
      );

      // 6. Submit correct current password and new password
      await page.fill('input[placeholder="Enter current password"]', "InitialPass123");
      await page.fill('input[placeholder="At least 8 characters"]', "NextSecurePass456");
      await page.fill('input[placeholder="Re-enter new password"]', "NextSecurePass456");
      await page.click('form.member-form button[type="submit"]');

      // 7. Verify success notice and session revocation
      await expect(page.locator("form.member-form .form-success")).toContainText(
        "Password updated successfully",
      );
      // User is signed out on password change
      await expect(page.locator('a[href="/login"].login-link')).toBeVisible({ timeout: 10000 });

      // 8. Assert PostgreSQL credential_generation incremented
      const updatedPg = runDbHelper([username]);
      expect(updatedPg.user.credential_generation).toBe(1);

      // 9. Login with old password must fail
      await page.goto("/login");
      await page.fill('input[name="email"]', username);
      await page.fill('input[name="password"]', "InitialPass123");
      await page.click('button[type="submit"]');
      await expect(page.locator(".form-feedback")).toContainText("Invalid username or password");

      // 10. Login with new password must succeed
      await page.fill('input[name="password"]', "NextSecurePass456");
      await page.click('button[type="submit"]');
      await expect(page.locator("button.account-trigger")).toBeVisible();
    } finally {
      if (ownedUserIds.length > 0) {
        runDbHelper(["--cleanup", ...ownedUserIds]);
      }
    }
  });

  test("case 2: password reset outbox capture, reset link confirmation, and login", async ({
    page,
    request,
  }) => {
    const suffix = crypto.randomBytes(5).toString("hex");
    const username = `reset_${suffix}`;
    const email = `${username}@example.test`;
    const ownedUserIds: string[] = [];

    try {
      // 1. Sign up
      await page.goto("/signup");
      await page.fill('input[name="username"]', username);
      await page.fill('input[name="email"]', email);
      await page.fill('input[name="password"]', "InitialPass123");
      await page.fill('input[name="confirmPassword"]', "InitialPass123");
      const regPromise1 = page.waitForResponse(
        (r) => r.url().includes("/auth/register") && r.status() === 201,
      );
      await page.click('button[type="submit"]');
      const regRes = await regPromise1;
      const regBody = await regRes.json().catch(() => null);
      if (regBody?.data?.id) {
        ownedUserIds.push(regBody.data.id);
      }
      await expect(page.locator(".form-feedback")).toContainText("Account created successfully");

      // Record ID from DB read if needed
      const initialPg = runDbHelper([username]);
      if (initialPg?.user?.id && !ownedUserIds.includes(initialPg.user.id)) {
        ownedUserIds.push(initialPg.user.id);
      }

      // 2. Request password reset
      await page.goto("/login/reset");
      await page.fill('input[name="email"]', email);

      const resetReqPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/password-resets") && r.status() === 202,
        { timeout: 15000 },
      );
      await page.click('button[type="submit"]');
      await resetReqPromise;

      await expect(page.locator(".form-feedback")).toContainText(
        "If an account exists for that email, a password reset link has been sent.",
      );

      // 3. Trigger bounded outbox drain explicitly
      const drainRes = await request.post("http://127.0.0.1:54601/_test/drain-reset-outbox");
      if (!drainRes.ok()) {
        console.error(`[DRAIN_ERROR] status=${drainRes.status()} body=${await drainRes.text()}`);
      }
      expect(drainRes.ok()).toBeTruthy();

      // Retrieve captured reset link
      const linkRes = await request.get(
        `http://127.0.0.1:54601/_test/latest-reset-link?email=${encodeURIComponent(email)}`,
      );
      expect(linkRes.ok()).toBeTruthy();
      const linkBody = await linkRes.json();
      const capturedToken = linkBody.token;
      expect(capturedToken).toBeTruthy();

      // 4. Navigate to reset confirmation page using the captured token
      await page.goto(`/login/reset-confirm?token=${encodeURIComponent(capturedToken)}`);
      await expect(page.locator("h1")).toContainText("Set new password");

      // 5. Submit new password
      await page.fill('input[name="newPassword"]', "RecoveredPass789");
      await page.fill('input[name="confirmPassword"]', "RecoveredPass789");
      await page.click('button[type="submit"]');
      await expect(page.locator(".form-feedback")).toContainText(
        "Your password has been reset successfully",
      );

      // 6. Assert PostgreSQL reset token marked consumed and credential generation bumped
      const resetPg = runDbHelper([username]);
      expect(resetPg.user.credential_generation).toBeGreaterThanOrEqual(1);
      expect(resetPg.passwordResetTokens.length).toBeGreaterThan(0);
      const consumedToken = resetPg.passwordResetTokens.find((t: any) => t.used_at !== null);
      expect(consumedToken).toBeDefined();

      // 7. Login with new password
      await page.goto("/login");
      await page.fill('input[name="email"]', username);
      await page.fill('input[name="password"]', "RecoveredPass789");
      await page.click('button[type="submit"]');
      await expect(page.locator("button.account-trigger")).toBeVisible();
    } finally {
      if (ownedUserIds.length > 0) {
        runDbHelper(["--cleanup", ...ownedUserIds]);
      }
    }
  });

  test("case 3: admin normal user denied, seeded admin allowed, status toggle, and 409 conflict handling", async ({
    page,
  }) => {
    const suffix = crypto.randomBytes(5).toString("hex");
    const readerUsername = `rdr_${suffix}`;
    const readerEmail = `${readerUsername}@example.test`;
    const targetUsername = `tgt_${suffix}`;
    const targetEmail = `${targetUsername}@example.test`;
    const ownedUserIds: string[] = [];
    let readerId: string | null = null;
    let targetId: string | null = null;

    try {
      // 1. Sign up normal reader user
      await page.goto("/signup");
      await page.fill('input[name="username"]', readerUsername);
      await page.fill('input[name="email"]', readerEmail);
      await page.fill('input[name="password"]', "ReaderPass123");
      await page.fill('input[name="confirmPassword"]', "ReaderPass123");
      const rdrRegPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/register") && r.status() === 201,
      );
      await page.click('button[type="submit"]');
      const rdrRegRes = await rdrRegPromise;
      const rdrRegBody = await rdrRegRes.json().catch(() => null);
      if (rdrRegBody?.data?.id) {
        readerId = rdrRegBody.data.id;
        ownedUserIds.push(readerId!);
      }
      await expect(page.locator(".form-feedback")).toContainText("Account created successfully");

      // Sign up target user
      await page.goto("/signup");
      await page.fill('input[name="username"]', targetUsername);
      await page.fill('input[name="email"]', targetEmail);
      await page.fill('input[name="password"]', "TargetPass123");
      await page.fill('input[name="confirmPassword"]', "TargetPass123");
      const tgtRegPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/register") && r.status() === 201,
      );
      await page.click('button[type="submit"]');
      const tgtRegRes = await tgtRegPromise;
      const tgtRegBody = await tgtRegRes.json().catch(() => null);
      if (tgtRegBody?.data?.id) {
        targetId = tgtRegBody.data.id;
        ownedUserIds.push(targetId!);
      }
      await expect(page.locator(".form-feedback")).toContainText("Account created successfully");

      // Confirm UUIDs via DB read if not captured from 201
      if (!readerId) {
        const rdrPg = runDbHelper([readerUsername]);
        readerId = rdrPg.user.id;
        if (!ownedUserIds.includes(readerId!)) ownedUserIds.push(readerId!);
      }
      if (!targetId) {
        const tgtPg = runDbHelper([targetUsername]);
        targetId = tgtPg.user.id;
        if (!ownedUserIds.includes(targetId!)) ownedUserIds.push(targetId!);
      }

      // 2. Normal reader logs in and attempts to access /admin/users -> denied by AdminGate
      await page.goto("/login");
      await page.fill('input[name="email"]', readerUsername);
      await page.fill('input[name="password"]', "ReaderPass123");

      const loginPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/login") && r.status() === 200,
      );
      await page.click('button[type="submit"]');
      const loginRes = await loginPromise;
      const loginData = await loginRes.json();
      const readerAccessToken = loginData.data?.accessToken;

      await expect(page.locator("button.account-trigger")).toBeVisible();

      // Assert actual authenticated backend API request returns HTTP 403 ADMIN_403
      const adminApiRes = await page.request.get("http://127.0.0.1:54602/api/v1/admin/users", {
        headers: {
          Authorization: `Bearer ${readerAccessToken}`,
        },
      });
      expect(adminApiRes.status()).toBe(403);
      const adminApiJson = await adminApiRes.json();
      expect(adminApiJson.error?.code).toBe("ADMIN_403");

      // Assert UI AdminGate blocks navigation
      await page.goto("/admin/users");
      await expect(page.locator("h1")).toContainText("Access denied");
      await expect(page.locator("main#main-content p.muted")).toContainText(
        "This page is for administrators only.",
      );
      await expect(page.locator("table.admin-table")).not.toBeVisible();

      // 3. Promote reader user to 'admin' role via backend helper with exact UUID
      runDbHelper(["--set-role", readerId!, "admin"]);
      const promotedPg = runDbHelper([readerId!]);
      expect(promotedPg.user.role).toBe("admin");

      // Re-login as promoted admin so session receives admin role
      await page.goto("/login");
      await page.fill('input[name="email"]', readerUsername);
      await page.fill('input[name="password"]', "ReaderPass123");
      await page.click('button[type="submit"]');
      await expect(page.locator("button.account-trigger")).toBeVisible();

      // 4. Admin navigates to /admin/users -> allowed by AdminGate
      await page.goto("/admin/users");
      await expect(page.locator("h1")).toContainText("User management");
      await expect(page.locator("table.admin-table")).toBeVisible();

      // 5. Search for target user in table
      await page.fill('input[type="search"]', targetUsername);
      const targetRow = page.locator(`tr:has-text("${targetUsername}")`);
      await expect(targetRow).toBeVisible();

      // 6. Lock target user account
      const lockButton = targetRow.locator('button[title="Lock account"]');
      await lockButton.click();

      // Confirm dialog & capture actual PATCH HTTP 200 response
      const confirmDialog = page.locator(".admin-user-dialog");
      await expect(confirmDialog).toBeVisible();

      const lockResponsePromise = page.waitForResponse(
        (r) =>
          r.url().includes("/admin/users/") &&
          r.url().includes("/status") &&
          r.request().method() === "PATCH",
      );
      await confirmDialog.locator('button:has-text("Confirm lock")').click();
      const lockRes = await lockResponsePromise;
      expect(lockRes.status()).toBe(200);

      // Assert feedback message
      await expect(page.locator("p.admin-feedback")).toContainText(
        `Account locked for ${targetUsername}.`,
      );

      // Verify in PostgreSQL: target status is 'locked' and version bumped to 2
      const lockedPg = runDbHelper([targetId!]);
      expect(lockedPg.user.status).toBe("locked");
      expect(lockedPg.user.version).toBe(2);

      // 7. Simulate concurrent modification before next admin action (UUID only)
      runDbHelper(["--bump-version", targetId!]);
      const bumpedPg = runDbHelper([targetId!]);
      expect(bumpedPg.user.version).toBe(3);

      // 8. Attempt to unlock target user with stale expectedVersion (stale version 2)
      const unlockButton = targetRow.locator('button[title="Unlock account"]');
      await unlockButton.click();
      await expect(confirmDialog).toBeVisible();

      const conflictResponsePromise = page.waitForResponse(
        (r) =>
          r.url().includes("/admin/users/") &&
          r.url().includes("/status") &&
          r.request().method() === "PATCH",
      );
      await confirmDialog.locator('button:has-text("Confirm unlock")').click();
      const conflictRes = await conflictResponsePromise;
      expect(conflictRes.status()).toBe(409);
      const conflictJson = await conflictRes.json();
      expect(conflictJson.error?.code).toBe("VERSION_409");

      // Assert 409 conflict error message displayed in dialog
      await expect(confirmDialog.locator(".admin-management-error")).toContainText(
        "User version conflict; another administrator modified this user. Reloaded directory.",
      );

      // Assert DB target remains locked and version remains 3 on conflict
      const postConflictPg = runDbHelper([targetId!]);
      expect(postConflictPg.user.status).toBe("locked");
      expect(postConflictPg.user.version).toBe(3);
    } finally {
      if (ownedUserIds.length > 0) {
        runDbHelper(["--cleanup", ...ownedUserIds]);
      }
    }
  });
});
