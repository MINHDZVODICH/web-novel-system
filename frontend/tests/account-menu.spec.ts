import { test, expect } from "@playwright/test";
test("account dropdown shows the requested links and anchors to its trigger", async ({ page }, info) => {
  await page.goto("/login"); await page.getByLabel("Username or email").fill("DemoReader"); await page.getByLabel("Password", { exact: true }).fill("Demo123!"); await page.getByRole("button", { name: "Log in", exact: true }).click(); await expect(page).toHaveURL("/");
  const trigger = page.locator("header").getByRole("button", { name: "Account", exact: true });
  await expect(page.locator("header").getByText("DemoReader", { exact: true })).toHaveCount(0); await expect(page.locator("header").getByRole("button", { name: "Log out", exact: true })).toHaveCount(0);
  await trigger.click(); const menu = page.getByRole("dialog", { name: "Account", exact: true });
  await expect(menu).toBeVisible(); await expect(menu.getByText("@DemoReader", { exact: true })).toBeVisible();
  await expect(menu.locator("nav a")).toHaveText(["My novels", "Profile", "Customization", "Bookmarks", "History", "My lists", "Saved lists"]);
  await expect(menu.locator(".account-group-title")).toHaveCount(0);
  const triggerBox = (await trigger.boundingBox())!, menuBox = (await menu.boundingBox())!;
  expect(Math.abs(menuBox.y - triggerBox.y - triggerBox.height - 8)).toBeLessThan(2); expect(Math.abs(menuBox.x + menuBox.width - triggerBox.x - triggerBox.width)).toBeLessThan(2); expect(menuBox.width).toBe(226);
  await page.screenshot({ path: `research/implementation/account-menu-${info.project.name}.png` });
  await page.keyboard.press("Escape"); await expect(menu).not.toBeVisible(); await expect(trigger).toBeFocused();
  await trigger.click(); await page.mouse.click(8, 200); await expect(menu).not.toBeVisible();
  await trigger.click(); await menu.getByRole("link", { name: "Customization", exact: true }).click(); await expect(page).toHaveURL(/\/profile\/customization$/);
  await trigger.click(); await menu.getByRole("button", { name: "Log out", exact: true }).click(); await expect(trigger).toHaveCount(0);
});
