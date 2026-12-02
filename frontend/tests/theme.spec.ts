import { test, expect, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/login?next=/profile/customization");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Theme", exact: true })).toBeVisible();
}

test("fresh visits use readable light surfaces across standalone and public pages", async ({ page }) => {
  for (const path of ["/", "/search", "/novels", "/rules", "/login", "/novels/lord-of-the-mysteries"]) {
    await page.goto(path);
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 248, 251)");
    await expect(page.locator("body")).toHaveCSS("color", "rgb(23, 33, 47)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBeTruthy();
  }
});

test("legacy dark settings become light accents without changing existing storage", async ({ page }) => {
  const legacy = JSON.stringify({ name: "Ember", values: [15, 13, 10, 20, 75] });
  await page.addInitScript(raw => {
    localStorage.setItem("chikari-theme", raw);
    localStorage.setItem("chikari-bookmarks", '["the-boxer"]');
  }, legacy);
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).not.toBe("rgb(21, 24, 29)");
  await expect(page.locator("body")).toHaveCSS("color", "rgb(23, 33, 47)");
  expect(await page.evaluate(() => localStorage.getItem("chikari-theme"))).toBe(legacy);
  expect(await page.evaluate(() => localStorage.getItem("chikari-bookmarks"))).toBe('["the-boxer"]');
});

test("light theme accents persist and reset to Daylight", async ({ page }) => {
  await login(page);
  await page.getByRole("button", { name: "Ember", exact: true }).click();
  await expect(page.getByRole("button", { name: "Ember", exact: true })).toHaveAttribute("aria-pressed", "true");
  const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", background);
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await page.getByRole("button", { name: "Reset theme", exact: true }).click();
  await expect(page.getByRole("button", { name: "Daylight", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 248, 251)");
});

test("broken theme data falls back to light without overwriting the original", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("chikari-theme", "{broken"));
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 248, 251)");
  expect(await page.evaluate(() => localStorage.getItem("chikari-theme"))).toBe("{broken");
});

test("blocked storage still allows the default light experience", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => { throw new DOMException("Blocked", "SecurityError"); };
    Storage.prototype.setItem = () => { throw new DOMException("Blocked", "SecurityError"); };
  });
  await page.goto("/");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 248, 251)");
  await expect(page.getByRole("heading", { name: "Trending", exact: true })).toBeVisible();
});

test("reader defaults to paper and dark preset persists without leaking into the site", async ({ page }) => {
  await page.goto("/novels/lord-of-the-mysteries/1");
  await expect(page.locator(".reader-page")).toHaveCSS("background-color", "rgb(255, 253, 248)");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Night", exact: true }).click();
  await expect(page.locator(".reader-page")).toHaveCSS("background-color", "rgb(21, 24, 29)");
  await expect(page.getByRole("dialog", { name: "Reader settings" })).toHaveCSS("color-scheme", "dark");
  await page.reload();
  await expect(page.locator(".reader-page")).toHaveCSS("background-color", "rgb(21, 24, 29)");
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(246, 248, 251)");
});

test("existing custom reader colors survive reload and theme conversion", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("chikari-reader-settings", JSON.stringify({ background: "#203040", textColor: "#f0e0d0", fontSize: 23 })));
  await page.goto("/novels/lord-of-the-mysteries/1");
  await expect(page.locator(".reader-page")).toHaveCSS("background-color", "rgb(32, 48, 64)");
  await expect(page.locator(".novel-text")).toHaveCSS("font-size", "23px");
  await page.reload();
  await expect(page.locator(".reader-page")).toHaveCSS("color", "rgb(240, 224, 208)");
});
