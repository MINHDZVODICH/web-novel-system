import { test, expect } from "@playwright/test";
import { id, login, manuscript, seed } from "./helpers/author";

test("shows total chapters and full relative update times", async ({ page }) => {
  const updated = new Date(Date.now() - 20 * 60000).toISOString();
  const chapter = { ...manuscript().chapters[0], updated };
  await seed(page, [manuscript({ updated, chapters: [chapter, { ...chapter, id: "draft", number: 2, title: "Second chapter", state: "draft" }] })]);
  await login(page);
  await expect(page.locator('[role="columnheader"]').filter({ hasText: "Chapters" })).toHaveText("Chapters");
  await expect(page.locator('[role="columnheader"]').filter({ hasText: "Action" })).toHaveText("Action");
  await expect(page.locator(".studio-row-chapters")).toHaveText("2 chapters");
  await expect(page.locator(".studio-row-updated")).toContainText("20 minutes ago");
  await expect(page.getByText("Local preview scenarios")).toHaveCount(0);
  await page.goto(`/author/works/${id}`);
  await expect(page.locator(".studio-chapter-row").first().locator("time")).toContainText("20 minutes ago");
});

test("filters by visibility and shows owner navigation", async ({ page }) => {
  const hidden = manuscript({ id: "local-22222222-2222-4222-8222-222222222222", title: "Hidden novel", visibility: "hidden" });
  await seed(page, [manuscript({ title: "Public novel" }), hidden]);
  await login(page);
  const filter = page.getByLabel("Filter novels by status");
  await expect(filter.locator('option[value="draft"]')).toHaveCount(0);
  await expect(filter.locator('option[value="private"]')).toHaveCount(0);
  await filter.selectOption("public");
  await expect(page.locator(".studio-directory-row")).toHaveCount(1);
  await expect(page.locator(".studio-directory-row")).toContainText("Public novel");
  await filter.selectOption("hidden");
  await expect(page.locator(".studio-directory-row")).toContainText("Hidden novel");
  await page.goto(`/novels/${id}`);
  await expect(page.locator(".local-novel-note svg")).toHaveClass(/lucide-chevron-right/);
  await expect(page.locator(".local-novel-note").getByRole("link", { name: "My novels" })).toHaveAttribute("href", "/author");
  await expect(page.locator(".local-novel-note").getByRole("link", { name: "Manage novel" })).toHaveAttribute("href", `/author/works/${id}`);
});
