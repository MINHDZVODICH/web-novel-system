import { test, expect, type Page } from "@playwright/test";
import { sampleContacts } from "../data/contact-messages";

async function sendContact(page: Page, subject: string, message: string, sender = false) {
  await page.goto("/contact");
  if (sender) {
    await page.getByLabel("Name (optional)", { exact: true }).fill("Test reader");
    await page.getByLabel("Email (optional)", { exact: true }).fill("reader@example.com");
  }
  if (subject) await page.getByLabel("Subject (optional)", { exact: true }).fill(subject);
  await page.getByRole("textbox", { name: "Message", exact: true }).fill(message);
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("saved to the admin Contact inbox");
}
async function login(page: Page, admin = true) {
  await page.goto("/login?next=/admin/contact");
  await page.getByLabel("Username or email").fill(admin ? "Admin" : "DemoReader");
  await page.getByLabel("Password", { exact: true }).fill(admin ? "AdminDemo2026!" : "Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/admin/contact");
}

test("contact submissions appear inline with sender details and persistent handling", async ({ page }, info) => {
  const posts: string[] = [];
  page.on("request", request => { if (request.method() === "POST") posts.push(request.url()); });
  const content = 'Please help with my account. <script>window.contactInjected = true</script>';
  await sendContact(page, "Account help", content, true);
  await expect(page.getByRole("textbox", { name: "Message", exact: true })).toHaveValue("");
  await sendContact(page, "", "Anonymous follow-up");
  await login(page);
  await expect(page.getByRole("heading", { name: "Contact", exact: true })).toBeVisible();
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(sampleContacts.length + 2);
  const nav = page.getByRole("navigation", { name: "Admin navigation", exact: true });
  await expect(nav.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(page.locator(".admin-feedback-detail").getByText("Anonymous", { exact: true })).toBeVisible();
  await expect(page.locator(".admin-feedback-detail").getByText("Not provided", { exact: true })).toBeVisible();
  await page.locator(".admin-feedback-list").getByRole("button", { name: /Account help/ }).click();
  const detail = page.locator(".admin-feedback-detail");
  await expect(detail.getByText("Test reader", { exact: true })).toBeVisible();
  await expect(detail.getByText("reader@example.com", { exact: true })).toBeVisible();
  await expect(detail.getByText(content, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, "contactInjected"))).toBeUndefined();
  await page.getByLabel("Internal note").fill("Verifying the account issue.");
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Contact message resolved" })).toBeVisible();
  await page.reload();
  await page.locator(".admin-feedback-list").getByRole("button", { name: /Account help/ }).click();
  await expect(page.getByLabel("Internal note")).toHaveValue("Verifying the account issue.");
  await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("Resolved");
  await page.getByRole("combobox", { name: "Filter status", exact: true }).selectOption("resolved");
  await page.getByRole("searchbox", { name: "Search messages", exact: true }).fill("READER@EXAMPLE.COM");
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
  await page.screenshot({ path: `research/implementation/admin-contact-${info.project.name}.png`, fullPage: true });
  expect(posts).toEqual([]);
});

test("new contact messages arrive without losing an in-progress admin draft", async ({ page, context }) => {
  await login(page);
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(sampleContacts.length);
  const sender = await context.newPage();
  await sendContact(sender, "Live message", "First message while the inbox is open.");
  await expect(page.locator(".admin-feedback-list").getByRole("button", { name: /Live message/ })).toBeVisible();
  await page.locator(".admin-feedback-list").getByRole("button", { name: /Live message/ }).click();
  await page.getByLabel("Internal note").fill("Do not lose this unsaved note.");
  await sendContact(sender, "Second arrival", "Another message during review.");
  await expect(page.getByLabel("Internal note")).toHaveValue("Do not lose this unsaved note.");
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(sampleContacts.length + 2);
  await expect(page.locator(".admin-feedback-list").getByRole("button", { name: /Second arrival/ })).toBeVisible();
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-contact-messages")!));
  expect(records.find((record: { subject: string }) => record.subject === "Live message")).toMatchObject({ status: "resolved", note: "Do not lose this unsaved note." });
  await sender.close();
});

test("invalid contact fields and failed submissions keep the form and existing data", async ({ page }) => {
  await page.goto("/contact");
  const message = page.getByRole("textbox", { name: "Message", exact: true });
  await message.fill("   ");
  await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeDisabled();
  await page.getByLabel("Name (optional)", { exact: true }).fill("Keep this name");
  await page.getByLabel("Email (optional)", { exact: true }).fill("invalid-email");
  await message.fill("Keep this message on failure.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  expect(await page.evaluate(() => localStorage.getItem("chikari-contact-messages"))).toBeNull();
  await page.getByLabel("Email (optional)", { exact: true }).fill("valid@example.com");
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === "chikari-contact-messages") throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Could not save your message");
  await expect(message).toHaveValue("Keep this message on failure.");
  await expect(page.getByLabel("Name (optional)", { exact: true })).toHaveValue("Keep this name");
  expect(await page.evaluate(() => localStorage.getItem("chikari-contact-messages"))).toBeNull();
  await page.reload();
  await page.evaluate(() => localStorage.setItem("chikari-contact-messages", '[{"message":"preserve this invalid record"}]'));
  await message.fill("Do not overwrite broken storage.");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("main").getByRole("status")).toContainText("Could not save your message");
  await expect(message).toHaveValue("Do not overwrite broken storage.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-contact-messages"))).toContain("preserve this invalid record");
  await login(page);
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Contact messages could not be loaded");
  await expect(page.getByLabel("Internal note")).toHaveCount(0);
});

test("failed admin reviews preserve the stored message and unsaved note", async ({ page }) => {
  await sendContact(page, "Review failure", "Keep the submitted message intact.");
  await login(page);
  const saved = await page.evaluate(() => localStorage.getItem("chikari-contact-messages"));
  await page.getByLabel("Internal note").fill("Unsaved investigation note.");
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === "chikari-contact-messages") throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Could not save the review");
  await expect(page.getByLabel("Internal note")).toHaveValue("Unsaved investigation note.");
  expect(await page.evaluate(() => localStorage.getItem("chikari-contact-messages"))).toBe(saved);
  await page.reload();
  await expect(page.getByLabel("Internal note")).toHaveValue("");
});

test("contact contents remain hidden from guest and reader admin views", async ({ page }) => {
  await sendContact(page, "Private contact", "Private contact content.");
  await page.goto("/admin/contact");
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByText("Private contact content.", { exact: true })).toHaveCount(0);
  await login(page, false);
  await expect(page.getByRole("heading", { name: "Access denied", exact: true })).toBeVisible();
  await expect(page.getByText("Private contact content.", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Internal note")).toHaveCount(0);
});

test("sample contacts appear in existing inboxes and retain edits without duplicates", async ({ page }) => {
  await page.goto("/contact");
  await page.evaluate(() => localStorage.setItem("chikari-contact-messages", "[]"));
  await login(page);
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(sampleContacts.length);
  await expect(page.locator(".admin-feedback-detail").getByRole("heading", { name: "[Sample] Unable to reset my password", exact: true })).toBeVisible();
  await page.getByLabel("Internal note").fill("Sample message handled.");
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await page.reload();
  await expect(page.locator(".admin-feedback-list li")).toHaveCount(sampleContacts.length);
  await expect(page.getByLabel("Internal note")).toHaveValue("Sample message handled.");
  await expect(page.locator(".admin-feedback-detail > .admin-status")).toHaveText("Resolved");
});
