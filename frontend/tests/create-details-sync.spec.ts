import { test, expect } from "@playwright/test";
import { login, seed, id } from "./helpers/author";

test("create and novel details use the same field order and no inline preview", async ({ page }) => {
  await seed(page);
  await login(page, "/author/new");
  const createForm = page.locator("form.studio-create-novel");
  const labels = async () => page.locator("form.studio-form").first().evaluate(form => Array.from(form.querySelectorAll("input:not([type=checkbox]):not([type=file]), textarea, select, fieldset.studio-genres")).map(el => el.tagName === "FIELDSET" ? "Genres" : (el as HTMLElement).closest("label")?.childNodes[0]?.textContent?.trim()));
  const createLabels = await labels();
  await expect(createForm.getByRole("complementary", { name: "Novel preview" })).toHaveCount(0);
  await page.goto(`/author/works/${id}`);
  await page.getByRole("tab", { name: "Novel details" }).click();
  expect(createLabels).toEqual(await labels());
});
