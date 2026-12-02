import { test, expect } from "@playwright/test";

const book = "/novels/lord-of-the-mysteries";
const path = `${book}/1`;

test("reader comment button scrolls to comments without advancing the chapter", async ({ page }) => {
  await page.goto(path);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Reader settings", exact: true });
  await settings.getByRole("switch", { name: "Continuous scroll", exact: true }).click();
  await settings.getByRole("button", { name: "Close settings" }).click();
  await page.getByRole("navigation", { name: "Reader", exact: true }).getByRole("button", { name: "Comments", exact: true }).click();
  await expect(page.locator("#chapter-comments")).toBeInViewport();
  await expect(page.getByRole("dialog", { name: "Chapter comments", exact: true })).not.toBeVisible();
  await expect(page).toHaveURL(/lord-of-the-mysteries\/1$/);
});

test("chapter picker matches the book detail titles and shares read markers", async ({ page }) => {
  await page.goto(book);
  const chapterLink = page.locator(`.chapter-row a[href="${path}"]`);
  const title = await chapterLink.locator("span").first().textContent();
  await chapterLink.click();
  await expect(page.locator(".novel-chapter-heading > p")).toHaveText(title!);
  await page.locator(".novel-chapter-heading").getByRole("button", { name: "Chapter 1", exact: true }).click();
  const picker = page.getByRole("dialog", { name: "Chapters", exact: true });
  await expect(picker.getByRole("heading", { name: /^Chapters \(\d+\)$/ })).toBeVisible();
  const chapter = picker.locator(".reader-chapter-row.active");
  await expect(chapter.locator(".reader-chapter-name")).toHaveText(title!);
  await expect(picker.locator(".reader-chapter-choices")).toHaveCSS("overflow-y", "scroll");
  await chapter.getByRole("button", { name: "Mark read chapter 1", exact: true }).click();
  await picker.getByRole("searchbox", { name: "Find chapter" }).fill("Crimson");
  await expect(picker.locator(".chapter-choice")).toHaveCount(1);
  await page.goto(book);
  await expect(page.getByRole("button", { name: "Mark unread episode 1", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("published novels use the reference layout and show a missing-chapter state", async ({ page }) => {
  for (const [url, title] of [[path, "Lord of the Mysteries"], ["/novels/shadow-slave/1", "Shadow Slave"]]) {
    await page.goto(url);
    await expect(page.locator(".reference-reader h1")).toHaveText(title);
    await expect(page.locator(".novel-text > p").first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Chapter navigation", exact: true })).toHaveCount(2);
  }
  await page.goto(`${book}/999999999`);
  await expect(page.getByRole("heading", { name: "Chapter not included" })).toBeVisible();
  await expect(page.locator(".novel-text")).toHaveCount(0);
});

test("reference chapter navigation and reader typography persist", async ({ page }) => {
  await page.goto(path);
  await expect(page.locator(".reference-reader h1")).toHaveText("Lord of the Mysteries");
  await expect(page.locator(".novel-chapter-heading > p")).toContainText("Crimson");
  await page.locator(".novel-chapter-heading").getByRole("button", { name: "Chapter 1", exact: true }).click();
  const chapters = page.getByRole("dialog", { name: "Chapters", exact: true });
  await chapters.locator(`.chapter-choice[href="${book}/2"]`).click();
  await expect(page).toHaveURL(/\/2$/);
  await page.locator(".novel-chapter-heading").getByRole("link", { name: "Previous", exact: true }).click();
  await expect(page).toHaveURL(/\/1$/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Reader settings", exact: true });
  await expect(settings.getByRole("switch", { name: "Dictionary (temporarily unavailable)" })).toBeDisabled();
  await settings.getByRole("button", { name: "Georgia", exact: true }).click();
  await settings.getByRole("slider", { name: "Font size", exact: true }).focus();
  await page.keyboard.press("End");
  await settings.getByRole("button", { name: "Close settings" }).click();
  await page.reload();
  await expect(page.locator(".novel-text")).toHaveCSS("font-size", "32px");
  await expect(page.locator(".novel-text")).toHaveCSS("font-family", "Georgia, serif");
});

test("reference settings support pinning without background images or progress controls", async ({ page }) => {
  await page.goto(path);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Reader settings", exact: true });
  await expect(settings.getByLabel("Background image", { exact: true })).toHaveCount(0);
  await settings.getByRole("button", { name: "Pin settings", exact: true }).click();
  await expect(page.locator(".reference-reader")).toHaveClass(/settings-pinned/);
  await settings.getByRole("button", { name: "Close settings" }).click();
  await page.evaluate(() => window.scrollTo({ top: 500, behavior: "instant" }));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
