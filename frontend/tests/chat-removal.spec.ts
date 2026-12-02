import { test, expect } from "@playwright/test";

test("general chat is no longer linked or available", async ({ page }) => {
  for (const path of ["/", "/novels", "/novels"]) {
    await page.goto(path);
    await expect(page.locator('a[href^="/chat"]')).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "General Chat", exact: true })).toHaveCount(0);
  }
  const response = await page.goto("/chat");
  expect(response?.status()).toBe(404);
});
