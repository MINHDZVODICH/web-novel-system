import { expect, test, type Page } from "@playwright/test";

async function openCustomization(page: Page) {
  await page.goto("/login?next=%2Fprofile%2Fcustomization");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/customization$/);
}

test("profile style reaches the profile, header, account menu and user search", async ({ page }) => {
  await openCustomization(page);
  const style = page.locator("#profile-style");
  await style.getByRole("button", { name: "Gradient", exact: true }).click();
  await style.getByRole("button", { name: /Serif \(Lora\)/ }).click();
  await style.getByRole("button", { name: "Avatar", exact: true }).click();
  await style.getByRole("button", { name: "Hexagon", exact: true }).click();
  await style.getByRole("switch", { name: "Avatar ring" }).check();
  await style.getByRole("button", { name: "Card", exact: true }).click();
  await style.getByRole("button", { name: "Gradient card", exact: true }).click();
  await style.getByRole("button", { name: "Fill #f87171", exact: true }).click();
  await style.getByRole("button", { name: "Outline #60a5fa", exact: true }).click();
  await style.getByRole("button", { name: "Save changes" }).click();

  await page.goto("/u/DemoReader");
  const avatar = page.locator(".profile-heading .person-avatar");
  await expect(avatar).toHaveAttribute("data-shape", "Hexagon");
  await expect(avatar).toHaveAttribute("data-ring", "true");
  await expect(page.locator(".profile-heading .person-name")).toHaveCSS("font-family", /Lora/);
  await expect(page.locator(".profile-page")).toHaveAttribute("data-card", "Gradient card");
  await expect(page.locator(".profile-banner")).toHaveCSS("background-image", /linear-gradient/);
  await expect(page.getByRole("button", { name: /Create bio|Edit bio/ })).toHaveCSS("border-color", "rgb(96, 165, 250)");

  const headerAvatar = page.locator(".account-trigger .person-avatar");
  await expect(headerAvatar).toHaveAttribute("data-shape", "Hexagon");
  await page.locator("header").getByRole("button", { name: "Account", exact: true }).click();
  const account = page.getByRole("dialog", { name: "Account", exact: true });
  await expect(account.locator(".person-avatar")).toHaveAttribute("data-shape", "Hexagon");
  await expect(account.locator(".account-menu-identity strong")).toHaveCSS("font-family", /Lora/);
  await page.keyboard.press("Escape");

  // The header swaps the wide search box for an icon button on narrow screens.
  await page.locator("header .search-trigger:visible, header .mobile-search:visible").first().click();
  await page.getByRole("button", { name: "Users", exact: true }).click();
  await page.getByRole("textbox", { name: "Search series" }).fill("DemoReader");
  const result = page.locator(".search-result").filter({ hasText: "DemoReader" });
  await expect(result.locator(".person-avatar")).toHaveAttribute("data-shape", "Hexagon");
});

test("every offered name font is bundled", async ({ page }) => {
  await openCustomization(page);
  const families = ["Lora", "JetBrains Mono", "Space Grotesk", "Baloo 2", "Zilla Slab", "Bebas Neue", "Cinzel", "Orbitron", "Dancing Script", "Pacifico", "Permanent Marker", "Caveat", "Bangers", "UnifrakturCook", "Press Start 2P"];
  await page.evaluate(() => document.fonts.ready);
  for (const family of families) expect(await page.evaluate(font => document.fonts.check(`16px "${font}"`), family), family).toBe(true);
});

test("dark site colours stay readable and do not leak into the light reader", async ({ page }) => {
  await openCustomization(page);
  await page.getByRole("button", { name: "Dark", exact: true }).click();
  await page.getByRole("button", { name: "Sakura", exact: true }).click();
  await page.goto("/novels");
  const tokens = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return ["--success", "--warning", "--purple", "--danger", "--success-bg", "--warning-bg"].map(name => style.getPropertyValue(name).trim());
  });
  expect(tokens).toEqual(["#a3d9b6", "#efd298", "#d8b4fe", "#fecaca", "#21392f", "#3b3223"]);
  await page.goto("/series/the-boxer/1");
  const reader = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector(".reader-page")!);
    return [style.colorScheme, style.getPropertyValue("--card").trim(), style.getPropertyValue("--primary").trim()];
  });
  expect(reader).toEqual(["light", "#fff", "#245ec7"]);
});
