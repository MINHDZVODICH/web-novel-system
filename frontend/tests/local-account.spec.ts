import { test, expect } from "@playwright/test";

test("demo account signs in, survives reload and signs out without sending credentials", async ({ page }) => {
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  await page.goto("/login?next=/u/DemoReader");
  await page.getByRole("textbox", { name: "Username or email" }).fill("demo@local.test");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/u\/DemoReader$/);
  await expect(page.getByRole("heading", { name: "DemoReader", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator(".profile-page").getByRole("button", { name: "View avatar" })).toBeVisible();
  const storage = await page.evaluate(() => ({ session: JSON.parse(localStorage.getItem("chikari-local-account") || "null"), values: Object.values(localStorage).join(" ") }));
  expect(storage.session).toEqual({ id: "demo-reader", username: "DemoReader", email: "demo@local.test" });
  expect(storage.values).not.toContain("Demo123!");
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  await page.getByRole("dialog", { name: "Account", exact: true }).getByRole("button", { name: "Log out", exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("chikari-local-account"))).toBeNull();
  expect(posts).toEqual([]);
});

test("demo login rejects a wrong password and external return URLs", async ({ page }) => {
  await page.goto("/login?next=//example.com");
  await page.getByRole("textbox", { name: "Username or email" }).fill("demoreader");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Invalid username or password.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-local-account"))).toBeNull();
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  expect(new URL(page.url()).hostname).toBe("127.0.0.1");
});
