import { test, expect } from "@playwright/test";
import { body, id, login, manuscript, saved, seed } from "./helpers/author";

function drafts() {
  const base = manuscript().chapters[0];
  return [1, 2].map(number => ({ ...base, id: `draft-${number}`, number, title: `Story ${number}`, body, state: "draft" }));
}

test("publishes selected chapters together", async ({ page }) => {
  await seed(page, [manuscript({ status: "draft", visibility: "private", chapters: drafts() })]);
  await login(page, `/author/works/${id}`);
  await expect(page.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: "Select chapter 1" }).check();
  await page.getByRole("checkbox", { name: "Select chapter 2" }).check();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Publish later" })).toHaveCount(0);
  await page.getByRole("checkbox", { name: /I have read the content guidelines/ }).check();
  await expect(page.getByRole("button", { name: "Publish now" })).toBeEnabled();
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 chapters published" })).toBeVisible();
  expect((await saved(page)).books[0].chapters.every((c: { state: string }) => c.state === "published")).toBe(true);
});

test("schedules selected chapters more than 30 days ahead", async ({ page }) => {
  await seed(page, [manuscript({ status: "draft", visibility: "private", chapters: drafts() })]);
  await login(page, `/author/works/${id}`);
  await page.getByRole("checkbox", { name: "Select chapter 1" }).check();
  await page.getByRole("checkbox", { name: "Select chapter 2" }).check();
  await page.getByRole("checkbox", { name: "Publication time (optional)" }).check();
  await expect(page.getByRole("button", { name: "Publish now" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Publish later" })).toBeDisabled();
  const date = new Date(Date.now() + 60 * 86400000);
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  await page.getByLabel("Publication time", { exact: true }).fill(local);
  await page.getByRole("checkbox", { name: /I have read the content guidelines/ }).check();
  await page.getByRole("button", { name: "Publish later" }).click();
  await expect(page.getByRole("status").filter({ hasText: "2 chapters scheduled" })).toBeVisible();
  expect((await saved(page)).books[0].chapters.every((c: { scheduledVersion?: unknown }) => !!c.scheduledVersion)).toBe(true);
});

test("invalid selection leaves every chapter unchanged", async ({ page }) => {
  const chapters = drafts();
  chapters[1].body = "Too short";
  await seed(page, [manuscript({ status: "draft", visibility: "private", chapters })]);
  await login(page, `/author/works/${id}`);
  await page.getByRole("checkbox", { name: "Select chapter 1" }).check();
  await page.getByRole("checkbox", { name: "Select chapter 2" }).check();
  await page.getByRole("checkbox", { name: /I have read the content guidelines/ }).check();
  await page.getByRole("button", { name: "Publish now" }).click();
  await expect(page.locator(".studio-content [role=alert]")).toContainText("300–50,000");
  expect((await saved(page)).books[0].chapters.every((c: { state: string }) => c.state === "draft")).toBe(true);
});

test("individual chapter can be scheduled more than 30 days ahead", async ({ page }) => {
  await seed(page, [manuscript({ status: "draft", visibility: "private", chapters: drafts() })]);
  await login(page, `/author/works/${id}/write/draft-1`);
  await page.getByRole("checkbox", { name: "Publication time (optional)" }).check();
  const date = new Date(Date.now() + 60 * 86400000);
  await page.getByLabel("Publication time", { exact: true }).fill(new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16));
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page.getByRole("button", { name: "Publish later" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Publication scheduled" })).toBeVisible();
});
