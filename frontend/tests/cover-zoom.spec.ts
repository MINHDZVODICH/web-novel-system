import { test, expect } from "@playwright/test";
import { id, login, seed } from "./helpers/author";

test("novel details cover opens and closes an enlarged view", async ({ page }) => {
  await seed(page);
  await login(page, `/author/works/${id}`);
  await page.getByRole("tab", { name: "Novel details" }).click();
  const cover = (await page.getByRole("button", { name: "Enlarge cover" }).boundingBox())!;
  const change = (await page.getByText("Change cover", { exact: true }).boundingBox())!;
  expect(cover.x).toBeLessThan(change.x);
  expect(Math.abs(cover.y + cover.height / 2 - change.y - change.height / 2)).toBeLessThan(5);
  await page.getByRole("button", { name: "Enlarge cover" }).click();
  const dialog = page.getByRole("dialog", { name: "Enlarged cover" });
  await expect(dialog.getByRole("img", { name: "Cover of Harbor manuscript" })).toBeVisible();
  await dialog.getByRole("button", { name: "Close enlarged cover" }).click();
  await expect(dialog).not.toBeVisible();
});
