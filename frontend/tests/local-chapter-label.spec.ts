import { test, expect } from "@playwright/test";
import { id, login, manuscript, seed } from "./helpers/author";

test("local novel chapter labels preserve titles that contain chapter numbers", async ({ page }) => {
  const chapter = manuscript().chapters[0];
  await seed(page, [manuscript({ chapters: [chapter, { ...chapter, id: "second", number: 2, title: "Chapter 002" }] })]);
  await login(page, `/novels/${id}`);
  await expect(page.locator(".chapter-list").getByRole("link", { name: /Chapter 1 · The first light/ })).toBeVisible();
  await expect(page.locator(".chapter-list").getByRole("link", { name: /Chapter 2 · Chapter 002/ })).toBeVisible();
  await expect(page.locator(".detail-actions").getByRole("link", { name: /Chapter 1 · The first light/ })).toBeVisible();
  await page.goto(`/novels/${id}/2`);
  await expect(page.locator(".novel-chapter-heading > p")).toHaveText("Chapter 2 · Chapter 002");
  await page.goto(`/author/works/${id}`);
  await expect(page.locator(".studio-chapter-list")).toContainText("Chapter 2 · Chapter 002");
});
