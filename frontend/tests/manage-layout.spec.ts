import { test, expect } from "@playwright/test";
import { id, login, manuscript, seed, saved } from "./helpers/author";

test("manage chapters filters and genres in novel details", async ({ page }) => {
  const published = manuscript().chapters[0];
  await seed(page, [manuscript({ chapters: [published, { ...published, id: "draft", number: 2, title: "Another light", state: "draft" }] })]);
  await login(page, `/author/works/${id}`);
  await expect(page.getByRole("region", { name: "Novel actions" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Chapter 1 · The first light/ })).toBeVisible();
  await expect(page.locator(".studio-book-meta").getByText("2 chapters", { exact: true })).toBeVisible();
  await expect(page.locator(".studio-section-title").getByRole("link", { name: "New chapter" })).toBeVisible();
  await expect(page.getByRole("button", { name: "All", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Draft", exact: true }).click();
  await expect(page.getByRole("link", { name: /Another light/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /The first light/ })).toHaveCount(0);
  await page.getByRole("button", { name: "All", exact: true }).click();
  await expect(page.getByRole("link", { name: /The first light/ })).toBeVisible();
  await page.getByRole("button", { name: "Published", exact: true }).click();
  await page.getByRole("button", { name: "All", exact: true }).click();
  await page.getByRole("button", { name: "Sort chapters ascending" }).click();
  await expect(page.locator(".studio-chapter-row").first()).toContainText("Chapter 1");
  await page.getByRole("button", { name: "Search chapters" }).click();
  await page.getByRole("searchbox", { name: "Search chapters" }).fill("Another");
  await expect(page.locator(".studio-chapter-row")).toHaveCount(1);
  await page.getByRole("tab", { name: "Novel details" }).click();
  await expect(page.getByRole("tab", { name: "Genres" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Fantasy", exact: true }).check();
  await page.getByLabel("Novel title", { exact: true }).fill("Updated harbor");
  await expect(page.getByRole("complementary", { name: "Novel preview" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Preview", exact: true })).toHaveAttribute("href", `/novels/${id}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  expect((await saved(page)).books[0].genres).toContain("fantasy");
  expect((await saved(page)).books[0].title).toBe("Updated harbor");
  await expect(page.getByRole("region", { name: "Novel actions" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change status" })).toBeEnabled();
  await page.getByRole("button", { name: "Change status" }).click();
  await expect(page.getByRole("dialog", { name: "Change status" })).toBeVisible();
});

test("unpublished novels keep status and visibility disabled", async ({ page }) => {
  await seed(page, [manuscript({ status: "draft", visibility: "private", chapters: [] })]);
  await login(page, `/author/works/${id}`);
  await page.getByRole("tab", { name: "Novel details" }).click();
  await expect(page.getByRole("button", { name: "Change status" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Private", exact: true })).toBeDisabled();
});
