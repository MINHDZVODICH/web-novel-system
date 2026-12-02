import { test, expect, type Page } from "@playwright/test";
test.setTimeout(90000);
const novel = "/novels/shadow-slave-not-a-very-laid-back-life";
async function login(page: Page, next = "/profile/customization") {
  await page.goto("/login?next=" + encodeURIComponent(next));
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(next.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
}
test("member routes render, guard guests, and exclude the three detail routes", async ({ page }) => {
  await page.goto("/profile/lists"); await expect(page).toHaveURL(/\/login\?next=/);
  await login(page);
  for (const [path, heading] of [["/profile/bookmarks/import", "Import Bookmarks"], ["/profile/history", "History"], ["/profile/posts", "My posts"], ["/profile/comments", "My comments"], ["/profile/saved-posts", "Saved"], ["/profile/saved-lists", "Saved lists"], ["/profile/badges", "Badges"], ["/profile/blocked-users", "Blocked users"], ["/profile/connections", "Connections"], ["/profile/devices", "Devices"], ["/profile/early-access", "Early access"], ["/profile/customization", "Customization"], ["/notifications", "Notifications"], ["/messages", "Messages"], ["/messages/clubs", "Reading clubs"]]) {
    await page.goto(path); await expect(page.getByRole("heading", { name: heading, exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  }
  for (const path of ["/messages/123", "/messages/clubs/example", "/messages/clubs/example/1"]) expect((await page.goto(path))?.status()).toBe(404);
});
test("bookmark status, bulk changes and atomic import persist", async ({ page }) => {
  await login(page, novel);
  await page.getByRole("button", { name: "Bookmark", exact: true }).click(); await page.getByRole("button", { name: "Planning", exact: true }).click();
  await page.goto("/profile/bookmarks");
  await expect(page.getByRole("table")).toContainText("Shadow Slave");
  await page.getByLabel("Select all", { exact: true }).check(); await page.getByLabel("Bulk status").selectOption("Reading"); await page.getByRole("button", { name: "Apply (1)" }).click();
  await page.reload();  await expect(page.getByRole("table")).toContainText("Reading");
  await page.goto("/profile/bookmarks/import"); await page.getByLabel("Import bookmark file").setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"bookmarks":[{"key":"novel:shadow-slave-not-a-very-laid-back-life","status":"INVALID"}]}') });
  await expect(page.getByRole("status")).toContainText("Unknown reading status");
  expect(await page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("chikari-member:demo-reader")!).bookmarks).length)).toBe(1);
  await page.getByLabel("Import bookmark file").setInputFiles({ name: "valid.csv", mimeType: "text/csv", buffer: Buffer.from('key,title,status,rating,chapter\nnovel:shadow-slave-not-a-very-laid-back-life,Test,Completed,9,10') });
  await page.getByRole("button", { name: "Import 1 bookmarks" }).click(); await expect(page.getByRole("status")).toContainText("Imported 1");
  await page.goto("/profile/bookmarks");  await expect(page.getByRole("table")).toContainText("Completed");
});
test("private list CRUD and catalog entries survive reload and stay private to guests", async ({ page }) => {
  await login(page, "/profile/lists"); await page.getByLabel("List visibility").selectOption("Private"); await page.getByPlaceholder("My cool list").fill("My private reads"); await page.getByRole("button", { name: "Create list", exact: true }).click();
  await page.getByRole("link", { name: "Edit", exact: true }).click(); await page.getByLabel("Search works to add").fill("Shadow Slave"); await page.getByRole("button", { name: "Shadow Slave: Not a very laid back life.", exact: true }).click();
  await page.reload(); await expect(page.getByRole("link", { name: "Shadow Slave: Not a very laid back life.", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "View list", exact: true }).click(); await expect(page).toHaveURL(/\/lists\/local-/); const url = page.url();
  await page.getByRole("button", { name: "Account", exact: true }).click(); await page.getByRole("dialog", { name:"Account", exact:true }).getByRole("button", {name:"Log out",exact:true}).click(); await page.goto(url); await expect(page.getByRole("heading", { name: "List not found" })).toBeVisible();
  await login(page, "/profile/lists"); page.once("dialog", d => d.accept()); await page.getByRole("button", { name: "Delete list My private reads" }).click(); await page.reload(); await expect(page.getByText("You haven't created any lists yet.", { exact: false })).toBeVisible();
});
test("comments, replies, votes and reviews use the same persisted content", async ({ page }) => {
  await login(page, novel); await page.getByLabel("Comment content", { exact: true }).fill("Local parent comment"); await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByRole("button", {name:/^Comments.*1/})).toBeVisible();
  const parent = page.locator(".comment-item").filter({ hasText: "Local parent comment" }); await expect(parent).toBeVisible(); await parent.getByRole("button", { name: "Reply", exact: true }).click();
  await page.getByLabel("Reply content").fill("Local child reply"); await page.getByRole("button", { name: "Post", exact: true }).last().click();
  await parent.getByRole("button", { name: "Like", exact: true }).click(); await page.reload();
  await expect(page.locator(".comment-replies").getByText("Local child reply", { exact: true })).toBeVisible(); await expect(page.locator(".comment-item").filter({ hasText: "Local parent comment" }).getByRole("button", { name: "Like", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /^Reviews/ }).click(); await page.getByRole("button", { name: "Write a review" }).click(); await page.getByLabel("Review title", { exact: true }).fill("My local review"); await page.getByLabel("Review rating", { exact: true }).fill("8.5"); await page.getByLabel("Review content", { exact: true }).fill("A local reading impression."); await page.getByRole("button", { name: "Post review", exact: true }).click();
  await expect(page.getByRole("button", {name:/^Reviews.*1/})).toBeVisible();
  const review = page.locator(".review-card").filter({ hasText: "My local review" }); await review.getByRole("link", { name: "Read review →" }).click(); await expect(page.getByRole("heading", { name: "My local review" })).toBeVisible(); await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/profile/saved-posts"); await expect(page.getByRole("heading", { name: "My local review" })).toBeVisible();
});
test("account preferences, theme and local club creation work", async ({ page }) => {
  await login(page, "/profile/customization");
  await page.goto("/profile/customization"); await page.getByRole("button", { name: "Ember", exact: true }).click(); const before = await page.evaluate(() => getComputedStyle(document.body).backgroundColor); await page.reload(); await expect(page.locator("body")).toHaveCSS("background-color", before);
  await page.goto("/messages/clubs"); await page.getByRole("button", { name: "New club", exact: true }).click(); await page.getByLabel("Search club work").fill("Boxer"); await page.getByRole("button", { name: "The Boxer", exact: true }).click(); await page.getByPlaceholder("Sunday Readers").fill("Weekend club"); await page.getByRole("button", { name: "Start club", exact: true }).click(); await page.reload(); await expect(page.getByRole("heading", { name: "Weekend club" })).toBeVisible(); await expect(page.locator('a[href^="/messages/clubs/"]')).toHaveCount(0);
});
test("corrupt or blocked member storage preserves existing data", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("chikari-member:demo-reader", "{broken")); await login(page, "/profile/lists"); await expect(page.getByRole("alert").filter({hasText:"Existing data was preserved"})).toContainText("Existing data was preserved"); await page.getByPlaceholder("My cool list").fill("Cannot overwrite"); await page.getByRole("button", { name: "Create list", exact: true }).click(); expect(await page.evaluate(() => localStorage.getItem("chikari-member:demo-reader"))).toBe("{broken");
});
