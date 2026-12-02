import { test, expect } from "@playwright/test";

test("novel shelves and Discover more have no format filter", async ({ page }) => {
  for (const path of ['/novels', '/novels/weapons-of-mass-destruction']) {
    await page.goto(path);
    const shelves = page.locator('section.shelf');
    expect(await shelves.count()).toBeGreaterThan(0);
    await expect(shelves.locator('.filter-trigger')).toHaveCount(0);
    await expect(shelves.locator('article').first()).toBeVisible();
  }
});

test("format filters are removed from all home shelves", async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('chikari-types', '[]');localStorage.setItem('chikari-medium', 'comic'); });
  await page.goto('/');
  await expect(page.locator('section.shelf article').first()).toBeVisible();
  for (const title of ['Trending', 'Most Bookmarked']) {
    const shelf = page.locator(`section.shelf[aria-label="${title}"]`);
    await shelf.locator('.filter-trigger').click();
    await expect(shelf.getByRole('menuitemcheckbox')).toHaveCount(0);
    await expect(shelf.getByRole('menuitemradio', { name: 'Today', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await expect(page.locator('section.shelf:not([aria-label="Trending"]):not([aria-label="Most Bookmarked"]) .filter-trigger')).toHaveCount(0);
});
