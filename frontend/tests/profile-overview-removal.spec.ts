import { expect, test } from "@playwright/test";

test("removed overview is unavailable to visitors", async ({ page }) => {
  await page.goto("/profile/overview");
  await expect(page.getByRole("heading", { name: /not found/i })).toBeVisible();
});

test("overview is removed and profile navigation uses customization", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Username or email").fill("DemoReader");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await page.goto("/profile/overview");
  await expect(page.getByRole("heading", { name: /not found/i })).toBeVisible();
  await page.goto("/profile");
  await expect(page).toHaveURL(/\/profile\/customization$/);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("link", { name: "Profile" })).toHaveAttribute("href", "/profile/customization");
  await expect(page.locator('a[href="/profile/overview"]')).toHaveCount(0);
  await page.evaluate(() => {
    const key = "chikari-member:demo-reader";
    const data = JSON.parse(localStorage.getItem(key) || "{}");
    data.notifications = [{ id: 123, type: "New followers", text: "Saved notification", read: false, href: "/profile/overview", created: new Date().toISOString() }];
    localStorage.setItem(key, JSON.stringify(data));
    window.dispatchEvent(new Event("chikari-members"));
  });
  await page.goto("/notifications");
  await expect(page.getByRole("link", { name: "Saved notification" })).toHaveAttribute("href", "/profile/customization");
});
