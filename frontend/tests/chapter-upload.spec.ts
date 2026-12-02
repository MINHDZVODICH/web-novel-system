import { test, expect } from "@playwright/test";
import { zipSync, strToU8 } from "fflate";
import { id, login, manuscript, seed, saved } from "./helpers/author";

test("imports ZIP chapters as drafts and rejects duplicate numbers without changing existing chapters", async ({ page }) => {
  await seed(page, [manuscript({ chapters: [], status: "draft", visibility: "private" })]);
  await login(page, `/author/works/${id}`);
  const input = page.getByLabel("Upload chapter ZIP");
  const tooltip = page.getByRole("tooltip", { includeHidden: true });
  await expect(tooltip).toBeHidden();
  await input.focus();
  await expect(tooltip).toBeVisible();
  await expect(tooltip).toContainText("1-chapter title.docx");
  await input.setInputFiles("chapter-samples.zip");
  await expect(page.getByRole("status").filter({ hasText: "100 chapters" })).toBeVisible();
  const chapters = (await saved(page)).books[0].chapters;
  expect(chapters).toHaveLength(100);
  expect(chapters.every((chapter: { state: string; body: string }) => chapter.state === "draft" && chapter.body === chapters[0].body)).toBe(true);
  expect(chapters.map((chapter: { number: number }) => chapter.number)).toEqual(Array.from({ length: 100 }, (_, i) => i + 1));
  const duplicate = zipSync({ "1-Duplicate.txt": strToU8("A replacement") });
  await input.setInputFiles({ name: "duplicate.zip", mimeType: "application/zip", buffer: Buffer.from(duplicate) });
  await expect(page.locator(".studio-content [role=alert]")).toContainText("already exists");
  expect((await saved(page)).books[0].chapters).toHaveLength(100);
});

test("rejects invalid file names and unsupported files without saving", async ({ page }) => {
  await seed(page, [manuscript({ chapters: [], status: "draft", visibility: "private" })]);
  await login(page, `/author/works/${id}`);
  const invalid = zipSync({ "chapter.txt": strToU8("Text"), "2-Good.txt": strToU8("Text") });
  await page.getByLabel("Upload chapter ZIP").setInputFiles({ name: "invalid.zip", mimeType: "application/zip", buffer: Buffer.from(invalid) });
  await expect(page.locator(".studio-content [role=alert]")).toContainText("file name");
  expect((await saved(page)).books[0].chapters).toHaveLength(0);
  const duplicates = zipSync({ "1-First.txt": strToU8("Text"), "1-Second.md": strToU8("Text") });
  await page.getByLabel("Upload chapter ZIP").setInputFiles({ name: "duplicates.zip", mimeType: "application/zip", buffer: Buffer.from(duplicates) });
  await expect(page.locator(".studio-content [role=alert]")).toContainText("already exists");
  expect((await saved(page)).books[0].chapters).toHaveLength(0);
});
