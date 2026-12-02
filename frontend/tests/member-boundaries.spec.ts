import { test, expect, type Page } from "@playwright/test";
import { gzipSync } from "node:zlib";
async function login(page: Page, next = "/profile/customization") {
  await page.goto("/login?next=" + encodeURIComponent(next)); await page.getByLabel("Username or email").fill("DemoReader"); await page.getByLabel("Password", { exact: true }).fill("Demo123!"); await page.getByRole("button", { name: "Log in", exact: true }).click(); await expect(page).not.toHaveURL(/\/login/);
}
test("XML and gzip imports validate before merging and restore chapter progress", async ({ page }) => {
  await login(page, "/profile/bookmarks/import"); const file = page.getByLabel("Import bookmark file");
  await file.setInputFiles({ name: "bad.xml", mimeType: "application/xml", buffer: Buffer.from('<!DOCTYPE bookmarks [<!ENTITY test "bad">]><bookmarks/>') }); await expect(page.getByRole("status")).toContainText("not supported");
  await file.setInputFiles({ name: "mal.xml", mimeType: "application/xml", buffer: Buffer.from('<myanimelist><manga><series_title>The Boxer</series_title><my_status>2</my_status><my_score>9</my_score><my_read_chapters>2</my_read_chapters></manga></myanimelist>') }); await page.getByRole("button", { name: "Import 1 bookmarks", exact: true }).click(); await expect(page.getByRole("status")).toContainText("Imported 1");
  await file.setInputFiles({ name: "library.json.gz", mimeType: "application/gzip", buffer: gzipSync(JSON.stringify({ bookmarks: [{ key: "novel:shadow-slave-not-a-very-laid-back-life", status: "Reading", rating: 8 }] })) }); await page.getByRole("button", { name: "Import 1 bookmarks", exact: true }).click(); await expect(page.getByRole("status")).toContainText("Imported 1");
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).bookmarks).length)).toBe(2);
  await page.goto("/profile/history"); await expect(page.getByText("Chapter 2 · 100%", { exact: false })).toBeVisible();
});
test("guest bookmarks and history remain separate from member data", async ({ page }) => {
  await page.goto("/series/the-boxer"); await page.getByRole("button", { name: "Bookmark", exact: true }).click();
  await login(page, "/profile/bookmarks"); await expect(page.getByText("No bookmarks yet.", { exact: false })).toBeVisible();
  await page.goto("/series/the-boxer/1"); await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("member:demo-reader:chikari-reading-history")||"[]").length)).toBe(1); await page.goto("/profile/history"); await expect(page.getByRole("heading", { name: "The Boxer", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account", exact: true }).click(); await page.getByRole("dialog", { name: "Account", exact: true }).getByRole("button", { name: "Log out", exact: true }).click(); await page.goto("/profile/bookmarks"); await expect(page.locator(".bookmarks-page .card-title").getByText("The Boxer", {exact:true})).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]"))).toHaveLength(0);
});
test("quota failures report failure and keep the last successfully saved list", async ({ page }) => {
  await login(page, "/profile/lists"); await page.getByPlaceholder("My cool list").fill("First saved list"); await page.getByRole("button", { name: "Create list", exact: true }).click(); await expect(page.getByRole("heading", { name: "First saved list" })).toBeVisible();
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key === "chikari-member:demo-reader") throw new DOMException("Quota", "QuotaExceededError"); return original.call(this, key, value); }; });
  await page.getByPlaceholder("My cool list").fill("Unsaved list"); await page.getByRole("button", { name: "Create list", exact: true }).click(); await expect(page.getByRole("alert").filter({ hasText: "Could not save your changes" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Unsaved list", exact: true })).toHaveCount(0); expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).lists.map((l: { title: string }) => l.title))).toEqual(["First saved list"]);
});
test("follow, block, reports and notifications persist without external writes", async ({ page }) => {
  await login(page, "/u/Joyboy00766"); await page.getByRole("button", { name: "Follow", exact: true }).click(); await page.reload(); await expect(page.getByRole("button", { name: "Following", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Report", exact: true }).click(); await page.getByRole("button", { name: "Submit report", exact: true }).click(); await expect(page.getByRole("dialog").getByRole("status")).toContainText("local moderation queue"); await page.getByRole("dialog").getByRole("button", { name: "Close", exact: true }).click();
  page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Block", exact: true }).click(); await page.goto("/profile/blocked-users"); await expect(page.getByRole("link", { name: "Joyboy00766", exact: true })).toBeVisible(); await page.getByRole("button", { name: "Unblock", exact: true }).click(); await expect(page.getByText("You haven't blocked anyone.", { exact: false })).toBeVisible();
  await page.goto("/notifications"); await page.getByRole("button", { name: "Mark all read" }).click(); await page.reload(); await expect(page.locator(".unread-notification")).toHaveCount(0);
});
test("auto reading and active reading time update the member overview", async ({ page }) => {
  await login(page, "/profile/customization"); await page.evaluate(() => { const key = "chikari-member:demo-reader"; const data = JSON.parse(localStorage.getItem(key) || "{}"); data.autoReading = "Always"; data.bookmarks ??= {}; localStorage.setItem(key, JSON.stringify(data)); });
  await page.clock.install(); await page.goto("/novels/shadow-slave-not-a-very-laid-back-life/1"); await expect(page.locator("#main-content").getByText("Chapter 1 1: A Desert It is.", {exact:true}).first()).toBeVisible(); await expect.poll(()=>page.evaluate(()=>JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).bookmarks["novel:shadow-slave-not-a-very-laid-back-life"]?.status)).toBe("Reading"); await page.clock.fastForward(16000);
  await expect.poll(() => page.evaluate(() => { const d = JSON.parse(localStorage.getItem("chikari-member:demo-reader")!); return Object.values(d.readingSeconds).reduce<number>((a, b) => a + Number(b), 0); })).toBeGreaterThanOrEqual(15);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).bookmarks["novel:shadow-slave-not-a-very-laid-back-life"].status)).toBe("Reading");
});
