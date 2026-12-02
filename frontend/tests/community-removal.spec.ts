import { test, expect } from "@playwright/test";

test("Community routes are removed and navigation has no Community links", async ({ page }) => {
  for (const path of ["/community", "/community/general-discussion", "/community/post/4100295"]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
  await page.goto("/novels");
  await expect(page.locator('a[href^="/community"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Find a story" })).toBeVisible();
});
