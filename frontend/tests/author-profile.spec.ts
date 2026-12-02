import { expect, test } from "@playwright/test";

test("author profiles show identity, stats, a share button and a link to their works", async ({ page }) => {
  await page.goto("/u/papapa");
  await expect(page.getByRole("heading", { name: "Papapa", level: 1 })).toBeVisible();
  await expect(page.locator(".author-avatar")).toHaveText("PA");
  await expect(page.locator(".author-bio")).toContainText("Papapa has 2 works");
  await expect(page.locator(".author-stats")).toContainText("298");
  await expect(page.getByRole("button", { name: "Share profile" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Works by Papapa" })).toHaveAttribute("href", "/authors/papapa");
  await expect(page.getByRole("link", { name: "View on chikari.moe" })).toHaveAttribute("href", "https://chikari.moe/authors/papapa");
});

test("the works page lists an author's works and links the name to their profile", async ({ page }) => {
  await page.goto("/authors/papapa");
  await expect(page.getByRole("heading", { name: "Works by Papapa" })).toBeVisible();
  await expect(page.locator(".author-grid .series-card")).toHaveCount(2);
  await page.getByRole("heading", { name: "Works by Papapa" }).getByRole("link", { name: "Papapa" }).click();
  await expect(page).toHaveURL(/\/u\/papapa$/);
});

test("the share button copies the author profile link", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/u/papapa");
  // Retry until React has hydrated and the copy fallback has run.
  await expect(async () => {
    await page.getByRole("button", { name: /Share profile|Link copied/ }).click();
    await expect(page.locator(".author-actions [role=status]")).toHaveText(/copied/i);
  }).toPass({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: "Link copied" })).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toBe("http://127.0.0.1:3001/u/papapa");
});

test("an unknown author still renders not found", async ({ page }) => {
  const response = await page.goto("/authors/nobody-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
});
