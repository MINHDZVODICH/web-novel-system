import { expect, test } from "@playwright/test";

test("demo lists belong to DemoReader and open their details", async ({ page }) => {
  await page.goto("/u/DemoReader/lists");
  const cards = page.locator(".public-list-card");
  await expect(cards).toHaveCount(4);
  await expect(cards.first()).toContainText("DemoReader");
  const title = await cards.first().locator("h3").innerText();
  await cards.first().click();
  await expect(page.locator(".public-list-detail h1")).toHaveText(title);
  await expect(page.locator(".list-detail-books a").first()).toBeVisible();
  await expect(page.getByRole("link", { name: "DemoReader's lists" })).toBeVisible();
  await page.goto("/u/SEVEN/lists");
  await expect(page.locator(".public-list-card").filter({ hasText: "DemoReader" })).toHaveCount(0);
});
