import { expect, test } from "@playwright/test";

test("reading two chapters keeps each chapter and completes the first", async ({ page }) => {
  const slug = "shadow-slave-not-a-very-laid-back-life";
  await page.goto(`/novels/${slug}/1`);
  await page.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").find((x: { chapter: number }) => x.chapter === 1)?.percent)).toBeGreaterThan(0);
  await page.evaluate(() => { const content = document.querySelector(".novel-text")!; window.scrollTo(0, window.scrollY + content.getBoundingClientRect().bottom - innerHeight + 2); });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").find((x: { chapter: number }) => x.chapter === 1)?.percent)).toBe(100);
  await page.goto(`/novels/${slug}/2`);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").length)).toBe(2);
  await page.goto(`/novels/${slug}`);
  await expect(page.getByRole("button", { name: "Mark unread episode 1" })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/continue-reading");
  await expect(page.locator(".history-card")).toHaveCount(2);
  await page.getByRole("button", { name: /Remove .* chapter 2 from history/ }).click();
  await expect(page.locator(".history-card")).toHaveCount(1);
  await expect(page.locator(".history-card")).toContainText("Completed");
  await page.reload();
  await expect(page.locator(".history-card")).toHaveCount(1);
});

test("invalid stored reading history is preserved when a chapter opens", async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("chikari-reading-history", "["));
  await page.goto("/novels/shadow-slave-not-a-very-laid-back-life/1");
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem("chikari-reading-history"))).toBe("[");
});

test("continuous reading completes a chapter before advancing", async ({ page }) => {
  const slug = "shadow-slave-not-a-very-laid-back-life";
  await page.goto("/");
  await page.evaluate(() => localStorage.setItem("chikari-reader-settings", JSON.stringify({ continuous: true })));
  await page.goto(`/novels/${slug}/1`);
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page).toHaveURL(new RegExp(`/novels/${slug}/2$`));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").find((x: { chapter: number }) => x.chapter === 1)?.percent)).toBe(100);
});

test("history retains more than one hundred chapters", async ({ page }) => {
  await page.goto("/novels/shadow-slave-not-a-very-laid-back-life/1");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").length)).toBe(1);
  await page.evaluate(() => {
    const entry = JSON.parse(localStorage.getItem("chikari-reading-history") || "[]")[0];
    localStorage.setItem("chikari-reading-history", JSON.stringify(Array.from({ length: 101 }, (_, i) => ({ ...entry, chapter: i + 1 }))));
  });
  await page.goto("/novels/shadow-slave-not-a-very-laid-back-life/102");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("chikari-reading-history") || "[]").length)).toBe(102);
});

test("leaderboard is available in the main app", async ({ page }) => {
  await page.goto("/leaderboard");
  await expect(page.getByRole("heading", { name: "Leaderboard" })).toBeVisible();
  await expect(page.getByText(/Demo data: rankings/)).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "Log in", exact: true }).click();
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Top reads" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Top authors" })).toBeVisible();
  await page.evaluate(() => history.pushState({}, "", "/leaderboard?board=authors&period=week"));
  await expect(page.getByRole("tab", { name: "Top authors" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tab", { name: "This week" })).toHaveAttribute("aria-selected", "true");
});

test("signup recovers when account storage is invalid", async ({ page }) => {
  await page.goto("/signup");
  await page.evaluate(() => localStorage.setItem("chikari-local-users-v1", "["));
  await page.getByLabel("Username", { exact: true }).fill("NewReader");
  await page.getByLabel("Email", { exact: true }).fill("reader@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Password1!");
  await page.getByLabel("Confirm password", { exact: true }).fill("Password1!");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("status")).not.toBeEmpty();
  await expect(page.getByRole("button", { name: "Create account" })).toBeEnabled();
});

test("admin newest sort orders by join date", async ({ page }) => {
  await page.goto("/login?next=/admin/users");
  await page.getByLabel("Username or email").fill("Admin");
  await page.getByLabel("Password", { exact: true }).fill("AdminDemo2026!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Sort by" })).toBeVisible();
  await expect(page.locator("tbody tr").first()).toContainText("Nguyễn Hoàng Nam");
});
