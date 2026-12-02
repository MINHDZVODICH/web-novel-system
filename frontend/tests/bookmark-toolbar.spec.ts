import { test, expect } from "@playwright/test";
import { library, bookKey, details } from "../lib/public-data";

const comic = library.find(book => book.medium === "comic" && !details["comic:" + book.slug]?.isNsfw)!;
const novel = library.find(book => book.medium === "novel" && !details["novel:" + book.slug]?.isNsfw)!;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(({ comicKey, novelKey }) => {
    if (localStorage.getItem("chikari-member:demo-reader") !== null) return;
    localStorage.setItem("chikari-member:demo-reader", JSON.stringify({ bookmarks: {
      [comicKey]: { status: "Reading", updated: "2026-11-10T00:00:00Z" },
      [novelKey]: { status: "Planning", updated: "2026-11-09T00:00:00Z" },
    } }));
  }, { comicKey: bookKey(comic), novelKey: bookKey(novel) });
  // Use the public local login flow so the test does not depend on session details.
  await page.goto("/login?next=%2Fprofile%2Fbookmarks");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/bookmarks$/);
});

test("compact toolbar defaults to both media and hides secondary actions", async ({ page }) => {
  await expect(page.getByRole("table")).toContainText(comic.title);
  await expect(page.getByRole("table")).toContainText(novel.title);
  await expect(page.getByRole("columnheader")).toHaveText(["", "Title", "Last read", "Status", "Continue"]);
  await expect(page.getByRole("checkbox")).toHaveCount(3);
  await expect(page.getByLabel("Bookmark type")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Statistics", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Bookmark type").selectOption("novel");
  await expect(page.getByRole("table")).not.toContainText(comic.title);
  await expect(page.getByRole("table")).toContainText(novel.title);
  await page.getByRole("button", { name: "Reset filters" }).click();
  await expect(page.getByRole("table")).toContainText(comic.title);
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Sort bookmarks").selectOption("updated-asc");
  await expect(page.locator("tbody tr").first()).toContainText(novel.title);
  await page.getByLabel("Search bookmarks").fill(comic.title);
  await expect(page.locator("tbody tr")).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("checkboxes are always available in table and posters without management buttons", async ({ page }) => {
  await expect(page.getByRole("button", { name: "Select", exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Bookmark tools")).toHaveCount(0);
  await page.getByLabel("Select all", { exact: true }).check();
  await expect(page.locator(".member-bulk")).toContainText("Selected 2");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator(".member-bulk")).toHaveCount(0);
  await expect(page.getByLabel("Select all", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Posters", exact: true }).click();
  await page.getByLabel("Select " + novel.title, { exact: true }).check();
  await expect(page.locator(".member-bulk")).toContainText("Selected 1");
});

test("row status changes inline, persists, and can remove a bookmark", async ({ page }) => {
  const status = page.getByLabel("Status for " + comic.title, { exact: true });
  await expect(status).toHaveValue("Reading");
  await status.selectOption("Completed");
  await expect(page.getByRole("dialog", { name: "Bookmark status", exact: true })).toHaveCount(0);
  await page.reload();
  await expect(status).toHaveValue("Completed");
  await status.selectOption("");
  await expect(page.locator("tbody")).not.toContainText(comic.title);
  await expect(page.locator("tbody")).toContainText(novel.title);
});
