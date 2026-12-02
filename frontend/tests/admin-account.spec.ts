import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, admin: boolean, next = "") {
  await page.goto("/login" + (next ? "?next=" + encodeURIComponent(next) : ""));
  await page.getByLabel("Username or email").fill(admin ? "admin@local.test" : "DemoReader");
  await page.getByLabel("Password", { exact: true }).fill(admin ? "AdminDemo2026!" : "Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(next || (admin ? "/admin/users" : "/"));
}
async function logout(page: Page) {
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("dialog", { name: "Account", exact: true }).getByRole("button", { name: "Log out", exact: true }).click();
}

test("admin signs in, persists, opens management and signs out without external writes", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  await page.goto("/admin/users");
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers$/);
  await expect(page.getByRole("heading", { name: "User management", exact: true })).toHaveCount(0);
  await page.getByLabel("Username or email").fill("ADMIN");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Invalid username or password.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-local-account"))).toBeNull();
  await login(page, true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "User management", exact: true })).toBeVisible();
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  const menu = page.getByRole("dialog", { name: "Account", exact: true });
  await expect(menu.getByText("@Admin", { exact: true })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Admin dashboard", exact: true })).toHaveAttribute("href", "/admin/users");
  await page.keyboard.press("Escape");
  const storage = await page.evaluate(() => ({ session: JSON.parse(localStorage.getItem("chikari-local-account") || "null"), all: Object.values(localStorage).join(" ") }));
  expect(storage.session).toEqual({ id: "demo-admin", username: "Admin", email: "admin@local.test", role: "admin" });
  expect(storage.all).not.toContain("AdminDemo2026!");
  await logout(page);
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fusers$/);
  expect(await page.evaluate(() => localStorage.getItem("chikari-local-account"))).toBeNull();
  expect(posts).toEqual([]);
});

test("reader accounts cannot open management or acquire its role from reader credentials", async ({ page }) => {
  await login(page, false);
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Account", exact: true }).getByRole("link", { name: "Admin dashboard", exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Access denied", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "User directory", exact: true })).toHaveCount(0);
  await page.evaluate(() => localStorage.setItem("chikari-local-account", JSON.stringify({ username: "DemoReader", email: "demo@local.test", role: "admin" })));
  await page.reload();
  await expect(page).toHaveURL(/\/login\?next=/);
});

test("admin and reader member data remain separate across account switches", async ({ page }) => {
  await login(page, false, "/profile/lists");
  await page.getByPlaceholder("My cool list").fill("Reader collection");
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reader collection", exact: true })).toBeVisible();
  await logout(page);
  await login(page, true, "/profile/lists");
  await expect(page.getByRole("heading", { name: "Reader collection", exact: true })).toHaveCount(0);
  await page.getByPlaceholder("My cool list").fill("Admin collection");
  await page.getByRole("button", { name: "Create list", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Admin collection", exact: true })).toBeVisible();
  const stored = await page.evaluate(() => ({ reader: JSON.parse(localStorage.getItem("chikari-member:demo-reader") || "null"), admin: JSON.parse(localStorage.getItem("chikari-member:demo-admin") || "null") }));
  expect(stored.reader.lists.map((list: { title: string }) => list.title)).toEqual(["Reader collection"]);
  expect(stored.admin.lists.map((list: { title: string }) => list.title)).toEqual(["Admin collection"]);
  await logout(page);
  await login(page, false, "/profile/lists");
  await expect(page.getByRole("heading", { name: "Reader collection", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Admin collection", exact: true })).toHaveCount(0);
});
