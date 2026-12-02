import { expect, test } from "@playwright/test";

test("profile shows reading statistics without the wall", async ({ page }) => {
  await page.goto("/login?next=/u/DemoReader");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Reading" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Reputation", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Reading log" })).toBeVisible();
  await expect(page.getByPlaceholder("Write something...")).toHaveCount(0);
  await expect(page.getByRole("tab", { name: "Wall" })).toHaveCount(0);
});

test("sample profiles show their own statistics", async ({ page }) => {
  await page.goto("/u/SEVEN");
  const stats = page.getByRole("region", { name: "Profile statistics" });
  await expect(stats).toBeVisible();
  await expect(stats.getByText("79500", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Reputation history" })).toBeVisible();
  await page.goto("/u/ABYSS_MONARCH");
  await expect(page.getByRole("region", { name: "Profile statistics" })).toBeVisible();
  await expect(page.getByText("79500", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Reputation history" })).toBeVisible();
  await expect(page.getByText("Vote data is not available yet.")).toHaveCount(0);
  await expect(page.getByText("No reading data yet.")).toHaveCount(0);
});
