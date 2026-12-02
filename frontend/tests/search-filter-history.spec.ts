import { test, expect } from "@playwright/test";

test("selected filters and result list survive opening a story, Back, and reload", async ({ page }) => {
  await page.goto('/search?medium=novel&sort=updated');
  await page.getByRole('button', { name: 'Genres', exact: true }).click();
  const genres = page.getByRole('group', { name: 'Genres', exact: true });
  if (page.viewportSize()!.width <= 640) await expect(page.getByRole('button', { name: 'Find a story', exact: true })).toBeHidden();
  await genres.getByRole('checkbox', { name: 'Fantasy', exact: true }).check();
  await genres.getByRole('button', { name: 'Done', exact: true }).click();
  await page.getByRole('button', { name: 'More filters', exact: true }).click();
  await page.getByRole('spinbutton', { name: 'Minimum chapters', exact: true }).fill('1000');
  await page.getByRole('button', { name: 'Statuses', exact: true }).click();
  const statuses = page.getByRole('group', { name: 'Statuses', exact: true });
  await statuses.getByRole('checkbox', { name: /^releasing$/i }).check();
  await statuses.getByRole('button', { name: 'Done', exact: true }).click();
  const chips = page.getByRole('group', { name: 'Active filters', exact: true });
  const selected = await chips.getByRole('button').allTextContents();
  const cards = page.locator('.catalog-results article');
  await expect(cards.first()).toBeVisible();
  const results = await cards.allTextContents();
  await cards.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/novels\/[^/?]+$/);
  await page.goBack();
  await expect(chips.getByRole('button')).toHaveText(selected);
  await expect(page.getByRole('spinbutton', { name: 'Minimum chapters' })).toHaveValue('1000');
  await expect(cards).toHaveText(results);
  await page.reload();
  await expect(chips.getByRole('button')).toHaveText(selected);
  await expect(cards).toHaveText(results);
});

test("URL restores every filter, sorting retains them, and Back/Forward restores sort", async ({ page }) => {
  await page.goto('/search?medium=novel&genre=fantasy&tag=20&status=releasing&language=english&minChapters=1000&year=2025&q=magic&more=1');
  const chips = page.getByRole('group', { name: 'Active filters', exact: true });
  await expect(chips).toContainText('Genre: Fantasy');
  await expect(chips).toContainText('Tag: Harem');
  await expect(chips).toContainText('Language: English');
  await expect(chips).toContainText('Status: releasing');
  await expect(page.getByRole('spinbutton', { name: 'Minimum chapters' })).toHaveValue('1000');
  await expect(page.getByRole('spinbutton', { name: 'Publication year' })).toHaveValue('2025');
  const query = page.getByRole('textbox', { name: 'Search titles' });
  await query.fill('');await query.pressSequentially('magic', { delay: 5 });
  await expect(query).toBeFocused();await expect(query).toHaveValue('magic');
  await page.getByRole('button', { name: 'Sort series: Popularity', exact: true }).click();
  await page.getByRole('menuitemradio', { name: 'Top Rated', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sort series: Top Rated', exact: true })).toBeVisible();
  const parameters = new URL(page.url()).searchParams;
  for (const [key, value] of [['tag','20'], ['status','releasing'], ['language','english'], ['minChapters','1000'], ['year','2025'], ['q','magic']]) expect(parameters.get(key)).toBe(value);
  await page.goBack();await expect(page.getByRole('button', { name: 'Sort series: Popularity', exact: true })).toBeVisible();
  await expect(chips).toContainText('Tag: Harem');
  await page.goForward();await expect(page.getByRole('button', { name: 'Sort series: Top Rated', exact: true })).toBeVisible();
  await page.reload();await expect(chips).toContainText('Language: English');
  await page.locator('.more-filter-fields').getByRole('button', { name: 'Clear filters', exact: true }).click();
  await page.reload();await expect(chips).toHaveCount(0);await expect(query).toHaveValue('');
});

test("Advanced Search has no Medium or format controls and always returns novels", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('chikari-medium', 'comic'));
  await page.goto('/search?medium=comic&type=');
  await expect(page.getByRole('button', { name: 'Comics', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Novels', exact: true })).toHaveCount(0);
  await expect(page.getByRole('textbox', { name: 'Search titles' })).toHaveAttribute('placeholder', 'Search novels…');
  await expect(page.locator('.catalog-results article').first()).toBeVisible();
  const hrefs = await page.locator('.catalog-results .card-link').evaluateAll(links => links.map(link => link.getAttribute('href')));
  expect(hrefs.every(href => href?.startsWith('/novels/'))).toBe(true);
  await page.getByRole('button', { name: 'More filters', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Types', exact: true })).toHaveCount(0);
});
