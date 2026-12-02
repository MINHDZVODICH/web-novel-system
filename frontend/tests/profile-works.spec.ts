import { test, expect } from "@playwright/test";

test("profile works lists only public published novels by its owner", async ({ page }) => {
  await page.addInitScript(() => {
    const chapter = { id: "chapter", number: 1, title: "Chapter", body: "Text", state: "published", scheduledAt: "", final: false, updated: "2026-01-01" };
    const book = { id: "local-1111", owner: "demo-reader", author: "DemoReader", title: "Public novel", description: "A novel", cover: "", genres: [], planned: 1, language: "English", visibility: "public", status: "releasing", hidden: false, warning: "", chapters: [chapter], created: "2026-01-01", updated: "2026-01-01" };
    localStorage.setItem("chikari-author-v1", JSON.stringify({ version: 1, enabled: [], books: [book, { ...book, id: "local-2222", title: "Private novel", visibility: "private" }, { ...book, id: "local-3333", title: "Other author's novel", owner: "another" }] }));
  });
  await page.goto("/u/DemoReader");
  await page.getByRole("link", { name: "Works", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Works by DemoReader" })).toBeVisible();
  await expect(page.getByText("Public novel", { exact: true })).toBeVisible();
  await expect(page.getByText("Private novel", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Other author's novel", { exact: true })).toHaveCount(0);
});

test("the owner's works include the same private draft shown in My novels", async ({ page }) => {
  await page.addInitScript(() => {
    const book = { id: "local-4444", owner: "demo-reader", author: "DemoReader", title: "My private draft", description: "A draft", cover: "", genres: [], planned: 1, language: "English", visibility: "private", status: "draft", hidden: true, warning: "", chapters: [], created: "2026-01-01", updated: "2026-01-01" };
    localStorage.setItem("chikari-author-v1", JSON.stringify({ version: 1, enabled: ["demo-reader"], books: [book] }));
  });
  await page.goto("/login?next=/author");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByText("My private draft", { exact: true })).toBeVisible();
  await page.goto("/u/DemoReader");
  await page.getByRole("link", { name: "Works", exact: true }).click();
  await expect(page.getByRole("link", { name: "My private draft" })).toBeVisible();
});

test("works use the shelf card layout and the author chip opens the author profile", async ({ page }) => {
  await page.addInitScript(() => {
    const chapter = { id: "chapter", number: 1, title: "Chapter", body: "Text", state: "published", scheduledAt: "", final: false, updated: "2026-01-01" };
    const book = { id: "local-5555", owner: "demo-reader", author: "DemoReader", title: "Carded novel", description: "A novel", cover: "", genres: [], planned: 1, language: "English", visibility: "public", status: "releasing", hidden: false, warning: "", chapters: [chapter], created: "2026-01-01", updated: "2026-01-01" };
    const draft = { ...book, id: "local-6666", title: "Carded draft", status: "draft", visibility: "private", hidden: true, chapters: [] };
    localStorage.setItem("chikari-author-v1", JSON.stringify({ version: 1, enabled: ["demo-reader"], books: [book, draft] }));
  });
  await page.goto("/login?next=/author");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.goto("/u/DemoReader/works");
  const cards = page.locator(".shelf-grid .series-card");
  await expect(cards).toHaveCount(2);
  await expect(cards.filter({ hasText: "Carded draft" }).locator(".card-badges")).toContainText("Draft");
  await page.goto("/novels/local-5555");
  await page.locator(".author-chip").click();
  await expect(page).toHaveURL(/\/u\/DemoReader$/);
  await expect(page.getByRole("heading", { name: "DemoReader" })).toBeVisible();
});

test("the works heading links back to the author profile", async ({ page }) => {
  await page.goto("/u/SEVEN/works");
  const heading = page.locator("h1.page-title");
  await expect(heading).toContainText("Works by SEVEN");
  await expect(heading.locator("a")).toHaveAttribute("href", "/u/SEVEN");
  await heading.locator("a").click();
  await expect(page).toHaveURL(/\/u\/SEVEN$/);
  await expect(page.getByRole("heading", { name: "SEVEN" })).toBeVisible();
});
