import { test, expect } from "@playwright/test";

test("profile style previews and saves a chosen name colour", async ({ page }) => {
  await page.goto("/login?next=%2Fprofile%2Fcustomization");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const profile = page.locator("#profile-style");
  const card = profile.locator(".style-card");
  await expect(card).toBeVisible();
  await expect(profile.getByText("Quick looks")).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "Full size" })).toHaveCount(0);
  await expect(card.getByText("Followers")).toBeVisible();
  await expect(card.getByText("Reputation")).toHaveCount(0);
  await expect(card.getByRole("link", { name: "View profile" })).toHaveAttribute("href", "/u/DemoReader");
  await expect(profile.getByRole("button", { name: "Save changes" })).toBeDisabled();
  await profile.getByRole("button", { name: "#f87171" }).click();
  await expect(profile.getByRole("button", { name: "Save changes" })).toBeEnabled();
  await profile.getByRole("button", { name: "Save changes" }).click();
  await page.reload();
  await expect(profile.getByRole("button", { name: "#f87171" })).toHaveAttribute("aria-pressed", "true");
  await profile.getByRole("button", { name: "Avatar", exact: true }).click();
  await expect(profile.getByRole("switch", { name: "Avatar ring" })).toBeEnabled();
  await profile.getByRole("button", { name: "Card", exact: true }).click();
  await expect(profile.getByText("Needs 5.5K rep")).toHaveCount(0);
  await card.getByRole("link", { name: "View profile" }).click();
  await expect(page).toHaveURL(/\/u\/DemoReader$/);
});

test("customization shows profile previews and preserves theme settings", async ({ page }) => {
  await page.goto("/login?next=%2Fprofile%2Fcustomization");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  const sections = page.getByRole("navigation", { name: "Customization sections" });
  await expect(sections.getByRole("link", { name: "Profile style" })).toHaveAttribute("href", "#profile-style");
  await expect(sections.getByRole("link", { name: "Visibility" })).toHaveCount(0);
  await expect(sections.getByRole("link", { name: "Theme" })).toHaveAttribute("href", "#theme");
  await expect(sections.getByRole("link", { name: "Reading & notifications" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Profile visibility" })).toHaveCount(0);
  for (const name of ["In comments", "On the leaderboard", "Your profile card"]) await expect(page.getByText(name, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Ember", exact: true }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Ember", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.goto("/profile/settings");
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
  await page.goto("/profile/preferences");
  await expect(page.getByRole("heading", { name: "Not Found" })).toBeVisible();
});
