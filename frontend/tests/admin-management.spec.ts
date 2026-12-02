import { test, expect, type Page } from "@playwright/test";
import policies from "../data/public/reference/info-pages.json";

test.beforeEach(async ({ page }, info) => {
  if (!info.title.startsWith("feedback displays") && !info.title.startsWith("feedback failures")) return;
  await page.addInitScript(() => {
    if (localStorage.getItem("chikari-member:demo-reader") !== null) return;
    localStorage.setItem("chikari-member:demo-reader", JSON.stringify({ posts: [{
      id: 4098263, kind: "post", scope: "board:site-feedback",
      title: "Option to delete an account", body: "Also to delete all data related to the account.",
    }] }));
  });
});

async function login(page: Page, next: string, admin = true) {
  await page.goto("/login?next=" + encodeURIComponent(next));
  await page.getByLabel("Username or email").fill(admin ? "Admin" : "DemoReader");
  await page.getByLabel("Password", { exact: true }).fill(admin ? "AdminDemo2026!" : "Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(next);
}

test("feedback displays content inline and persists review status and notes", async ({ page }, info) => {
  await login(page, "/admin/feedback");
  const detail = page.locator(".admin-feedback-detail");
  await expect(detail.getByRole("heading", { name: "Option to delete an account", exact: true })).toBeVisible();
  await expect(detail.getByText("Also to delete all data related to the account.", { exact: true })).toBeVisible();
  await page.getByLabel("Internal note").fill("Investigating the account deletion request.");
  await expect(page.getByRole("searchbox", { name: "Search feedback" })).toBeDisabled();
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Feedback resolved" })).toBeVisible();
  await expect(page).toHaveURL("/admin/feedback");
  await page.reload();
  await expect(page.getByLabel("Internal note")).toHaveValue("Investigating the account deletion request.");
  await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("Resolved");
  await expect(page.getByRole("combobox", { name: "Review status", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Discard changes", exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Filter status", exact: true }).selectOption("resolved");
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(1);
  await page.getByRole("searchbox", { name: "Search feedback" }).fill("no such submission");
  await expect(page.getByRole("heading", { name: "No feedback found", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search feedback" }).fill("");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `research/implementation/admin-feedback-management-${info.project.name}.png`, fullPage: true });
});

test("feedback starts empty without Community examples", async ({ page }) => {
  await login(page, "/admin/feedback");
  await expect(page.getByRole("heading", { name: "No feedback yet" })).toBeVisible();
  await expect(page.getByText("Option to delete an account", { exact: true })).toHaveCount(0);
});

test("feedback failures preserve drafts and never overwrite malformed stored reviews", async ({ page }) => {
  await login(page, "/admin/feedback");
  await page.getByLabel("Internal note").fill("Keep this draft on failure.");
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === "chikari-admin-feedback") throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not save the review");
  await expect(page.getByLabel("Internal note")).toHaveValue("Keep this draft on failure.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-admin-feedback"))).toBeNull();
  await page.reload();
  await page.evaluate(() => localStorage.setItem("chikari-admin-feedback", '{"snapshot:4098263":{"status":"invalid","note":"preserve me"}}'));
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Feedback could not be loaded");
  await expect(page.getByRole("button", { name: "Resolve", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("chikari-admin-feedback"))).toContain("preserve me");
});

test("policies are edited inline, cancelled safely, and rendered as text on public pages", async ({ page }, info) => {
  await login(page, "/admin/policy");
  await expect(page.locator(".admin-policy-document").getByRole("heading", { name: "Rules", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  const paragraph = page.getByRole("textbox", { name: "Community rules", exact: true });
  await paragraph.fill("Unsaved policy draft");
  await expect(page.getByRole("button", { name: "Privacy policy", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Unsaved policy draft", { exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("chikari-policy:rules"))).toBeNull();
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  const content = 'Updated local policy. <script>window.policyInjected = true</script>';
  await paragraph.fill("# Rules\n\n" + content + "\n\n## The basics\n\n• rule 1");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.locator(".admin-policy-document").getByText(content, { exact: true })).toBeVisible();
  await expect(page).toHaveURL("/admin/policy");
  await page.getByRole("button", { name: "Privacy policy", exact: true }).click();
  await expect(page.locator(".admin-policy-document").getByRole("heading", { name: "Privacy policy", exact: true })).toBeVisible();
  await expect(page).toHaveURL("/admin/policy");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `research/implementation/admin-policy-management-${info.project.name}.png`, fullPage: true });
  await page.goto("/rules");
  await expect(page.getByText(content, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "policyInjected"))).toBeUndefined();
  await expect(page.getByRole("heading", { name: "The basics", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(content, { exact: true })).toBeVisible();
});

test("policy restore requires confirmation and quota failures retain the draft and saved version", async ({ page }) => {
  await login(page, "/admin/policy");
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  await page.getByRole("textbox", { name: "Community rules", exact: true }).fill("# Rules\n\nPreviously saved policy.");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Policy saved" })).toBeVisible();
  const saved = await page.evaluate(() => localStorage.getItem("chikari-policy:rules"));
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  await page.getByRole("textbox", { name: "Community rules", exact: true }).fill("# Rules\n\nKeep this unsaved revision.");
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key.startsWith("chikari-policy:")) throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not save the policy");
  await expect(page.getByRole("textbox", { name: "Community rules", exact: true })).toHaveValue("# Rules\n\nKeep this unsaved revision.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-policy:rules"))).toBe(saved);
  await page.reload();
  await page.getByRole("button", { name: "Restore original", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Restore original policy", exact: true });
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Previously saved policy.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Restore original", exact: true }).click();
  await dialog.getByRole("button", { name: "Restore original", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Original policy restored" })).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-policy:rules")!))).toEqual(policies.rules);
});

test("malformed policies are preserved and conflicting edits cannot overwrite a newer version", async ({ page }) => {
  await login(page, "/admin/policy");
  await page.evaluate(() => localStorage.setItem("chikari-policy:rules", '[{"tag":"script","text":"preserve this invalid copy"}]'));
  await page.reload();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("The saved policy could not be read");
  await expect(page.getByRole("button", { name: "Edit policy", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("chikari-policy:rules"))).toContain("preserve this invalid copy");
  await page.goto("/rules");
  await expect(page.getByRole("heading", { name: "Rules", exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Showing the original version");
  await page.goto("/admin/policy");
  await page.getByRole("button", { name: "Restore original", exact: true }).click();
  await page.getByRole("dialog", { name: "Restore original policy", exact: true }).getByRole("button", { name: "Restore original", exact: true }).click();
  await page.getByRole("button", { name: "Edit policy", exact: true }).click();
  await page.getByRole("textbox", { name: "Community rules", exact: true }).fill("# Rules\n\nCurrent unsaved draft.");
  await page.evaluate(() => { const blocks = JSON.parse(localStorage.getItem("chikari-policy:rules")!); blocks[1].text = "Newer version from another tab."; localStorage.setItem("chikari-policy:rules", JSON.stringify(blocks)); });
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("changed in another tab");
  await expect(page.getByRole("textbox", { name: "Community rules", exact: true })).toHaveValue("# Rules\n\nCurrent unsaved draft.");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.getByText("Newer version from another tab.", { exact: true })).toBeVisible();
});

test("feedback and policy management keep the existing admin-only gate", async ({ page }) => {
  for (const route of ["/admin/feedback", "/admin/policy"]) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/login\?next=/);
  }
  await login(page, "/admin/feedback", false);
  await expect(page.getByRole("heading", { name: "Access denied", exact: true })).toBeVisible();
  await expect(page.getByLabel("Internal note")).toHaveCount(0);
  await page.goto("/admin/policy");
  await expect(page.getByRole("heading", { name: "Access denied", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit policy", exact: true })).toHaveCount(0);
});
