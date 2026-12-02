import { test, expect, type Page } from "@playwright/test";

async function login(page: Page, section: string) {
  await page.goto("/login?next=/admin/" + section);
  await page.getByLabel("Username or email").fill("Admin");
  await page.getByLabel("Password", { exact: true }).fill("AdminDemo2026!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/admin/" + section);
}

for (const section of ["feedback", "contact"]) {
  test(`${section} shares statuses, marks clicked New items in progress and persists terminal actions`, async ({ page }, info) => {
    await login(page, section);
    await expect(page.getByRole("combobox", { name: "Filter status", exact: true }).locator("option")).toHaveText(["All statuses", "New", "In Progress", "Dismissed", "Resolved"]);
    await expect(page.getByRole("combobox", { name: "Review status", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Save changes", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Discard changes", exact: true })).toHaveCount(0);
    const firstNew = page.locator(".admin-feedback-list button").filter({ has: page.locator(".admin-status-new") }).first();
    const title = await firstNew.locator("strong").innerText();
    await expect(firstNew.locator(".admin-status-new")).toHaveCSS("font-weight", "750");
    await firstNew.click();
    const row = page.locator(".admin-feedback-list button").filter({ hasText: title });
    const badge = page.locator(".admin-feedback-detail > .admin-status");
    await expect(row.locator(".admin-status")).toHaveText("In Progress");
    await expect(badge).toHaveText("In Progress");
    await page.reload();
    await row.click();
    await expect(badge).toHaveText("In Progress");
    await page.getByLabel("Internal note").fill("Handled and resolved.");
    await page.getByRole("button", { name: "Resolve", exact: true }).click();
    await expect(badge).toHaveText("Resolved");
    await page.reload();
    await row.click();
    await expect(badge).toHaveText("Resolved");
    await expect(page.getByLabel("Internal note")).toHaveValue("Handled and resolved.");
    await page.getByLabel("Internal note").fill("Reclassified as dismissed.");
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(badge).toHaveText("Dismissed");
    await page.reload();
    await row.click();
    await expect(badge).toHaveText("Dismissed");
    await expect(page.getByLabel("Internal note")).toHaveValue("Reclassified as dismissed.");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.screenshot({ path: `research/implementation/${section}-review-workflow-${info.project.name}.png`, fullPage: true });
  });

  test(`${section} keeps New and the note when automatic progress or terminal writes fail`, async ({ page }) => {
    await login(page, section);
    const storageKey = section === "feedback" ? "chikari-admin-feedback" : "chikari-contact-messages";
    const saved = await page.evaluate(key => localStorage.getItem(key), storageKey);
    await page.evaluate(key => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, name, value); }; }, storageKey);
    await page.locator(".admin-feedback-list button").filter({ has: page.locator(".admin-status-new") }).first().click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not mark");
    await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("New");
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved);
    await page.getByLabel("Internal note").fill("Preserve this unsaved note.");
    await page.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not save the review");
    await expect(page.getByLabel("Internal note")).toHaveValue("Preserve this unsaved note.");
    await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("New");
    expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBe(saved);
  });
}

test("legacy Feedback Open reviews retain their notes when migrated to the new workflow", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(() => localStorage.setItem("chikari-admin-feedback", JSON.stringify({ "snapshot:4098263": { status: "open", note: "Existing investigation note." } })));
  await login(page, "feedback");
  const row = page.locator(".admin-feedback-list button").filter({ hasText: "Option to delete an account" });
  await expect(row.locator(".admin-status")).toHaveText("New");
  await row.click();
  await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("In Progress");
  await expect(page.getByLabel("Internal note")).toHaveValue("Existing investigation note.");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-admin-feedback")!)["snapshot:4098263"])).toEqual({ status: "in_progress", note: "Existing investigation note." });
});
