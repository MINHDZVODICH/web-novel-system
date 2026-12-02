import { test, expect } from "@playwright/test";

test.describe("Sign-up validation and authentication flows", () => {
  test("a. Sign-up shows Username, Email, Password and Confirm password", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Confirm password", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Confirm password", { exact: true })).toHaveAttribute("type", "password");
  });

  test("b. Mismatched passwords: error under Confirm password; the account is not created (logging in with it fails)", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Username", { exact: true }).fill("MismatchUser");
    await page.getByLabel("Email", { exact: true }).fill("mismatch@example.com");
    await page.getByLabel("Password", { exact: true }).fill("Password123");
    await page.getByLabel("Confirm password", { exact: true }).fill("Password456");
    await page.getByRole("button", { name: "Create account", exact: true }).click();

    const confirmError = page.locator("#confirmPassword-error");
    await expect(confirmError).toBeVisible();
    await expect(confirmError).toHaveText("Passwords do not match.");
    await expect(page.getByLabel("Confirm password", { exact: true })).toHaveAttribute("aria-invalid", "true");

    // Account not created, login fails
    await page.goto("/login");
    await page.getByLabel("Username or email").fill("MismatchUser");
    await page.getByLabel("Password", { exact: true }).fill("Password123");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page.getByRole("status")).toHaveText("Invalid username or password.");
  });

  test("c. Rejected with an inline error under Password: 'abcdefgh', '12345678', 'Abcde12' (7 chars), 'Abcd123é'. Accepted: 'Abcd1234'", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Username", { exact: true }).fill("PasswordRulesUser");
    await page.getByLabel("Email", { exact: true }).fill("pwd@example.com");

    const rejectedPasswords = ["abcdefgh", "12345678", "Abcde12", "Abcd123\u00e9"];
    const passwordError = page.locator("#password-error");

    for (const badPwd of rejectedPasswords) {
      await page.getByLabel("Password", { exact: true }).fill(badPwd);
      await page.getByLabel("Confirm password", { exact: true }).fill(badPwd);
      await page.getByRole("button", { name: "Create account", exact: true }).click();
      await expect(passwordError).toBeVisible();
      await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("aria-invalid", "true");
    }

    // Now accepted: "Abcd1234"
    await page.getByLabel("Password", { exact: true }).fill("Abcd1234");
    await page.getByLabel("Confirm password", { exact: true }).fill("Abcd1234");
    await page.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(passwordError).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("Local account created");
  });

  test("d. Taken username (DemoReader) gives an error under Username; invalid email gives one under Email", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Username", { exact: true }).fill("DemoReader");
    await page.getByLabel("Email", { exact: true }).fill("invalid-email");
    await page.getByLabel("Password", { exact: true }).fill("Abcd1234");
    await page.getByLabel("Confirm password", { exact: true }).fill("Abcd1234");
    await page.getByRole("button", { name: "Create account", exact: true }).click();

    await expect(page.locator("#username-error")).toBeVisible();
    await expect(page.locator("#email-error")).toBeVisible();
    await expect(page.getByLabel("Username", { exact: true })).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByLabel("Email", { exact: true })).toHaveAttribute("aria-invalid", "true");
  });

  test("e. Show/hide toggle flips Password between password and text on /signup and /login; Confirm password stays password; getByLabel('Password',{exact:true}) matches one element on both pages", async ({ page }) => {
    // /signup
    await page.goto("/signup");
    await expect(page.getByLabel("Password", { exact: true })).toHaveCount(1);
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await expect(page.getByLabel("Confirm password", { exact: true })).toHaveAttribute("type", "password");

    const showHideSignup = page.getByRole("button", { name: "Show password", exact: true });
    await expect(showHideSignup).toBeVisible();
    await expect(showHideSignup).toHaveAttribute("aria-pressed", "false");

    await showHideSignup.click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
    await expect(page.getByLabel("Confirm password", { exact: true })).toHaveAttribute("type", "password");
    const hideBtnSignup = page.getByRole("button", { name: "Hide password", exact: true });
    await expect(hideBtnSignup).toHaveAttribute("aria-pressed", "true");

    await hideBtnSignup.click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await expect(page.getByLabel("Password", { exact: true })).toHaveCount(1);

    // /login
    await page.goto("/login");
    await expect(page.getByLabel("Password", { exact: true })).toHaveCount(1);
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");

    const showHideLogin = page.getByRole("button", { name: "Show password", exact: true });
    await expect(showHideLogin).toBeVisible();
    await showHideLogin.click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
    const hideBtnLogin = page.getByRole("button", { name: "Hide password", exact: true });
    await expect(hideBtnLogin).toHaveAttribute("aria-pressed", "true");

    await hideBtnLogin.click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");
    await expect(page.getByLabel("Password", { exact: true })).toHaveCount(1);
  });

  test("f. After a successful sign-up, a 'Log in' link to /login is visible and the message contains 'Local account created'", async ({ page }) => {
    await page.goto("/signup");
    await page.getByLabel("Username", { exact: true }).fill("SuccessFlowUser");
    await page.getByLabel("Email", { exact: true }).fill("success@example.com");
    await page.getByLabel("Password", { exact: true }).fill("ValidPass123");
    await page.getByLabel("Confirm password", { exact: true }).fill("ValidPass123");
    await page.getByRole("button", { name: "Create account", exact: true }).click();

    const status = page.getByRole("status");
    await expect(status).toContainText("Local account created");
    const loginLink = status.getByRole("link", { name: "Log in", exact: true });
    await expect(loginLink).toBeVisible();
    await expect(loginLink).toHaveAttribute("href", "/login");
  });

  test("g. No horizontal page overflow on /signup at 390px and 320px", async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/signup");
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth > document.documentElement.clientWidth;
      });
      expect(overflow).toBe(false);
    }
  });

  test("i. DemoReader can still log in with 'Demo123!'", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Username or email").fill("DemoReader");
    await page.getByLabel("Password", { exact: true }).fill("Demo123!");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/");
  });
});