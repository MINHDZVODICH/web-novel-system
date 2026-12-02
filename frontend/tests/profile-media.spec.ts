import { test, expect } from "@playwright/test";

for (const media of ["avatar", "banner"] as const) {
  test(`select, replace and delete a profile ${media}`, async ({ page }) => {
    await page.goto("/login?next=/u/DemoReader");
    await page.getByLabel("Username or email").fill("DemoReader");
    await page.getByLabel("Password", { exact: true }).fill("Demo123!");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await page.getByRole("button", { name: `View ${media}` }).click();
    const dialog = page.getByRole("dialog", { name: `Profile ${media}` });
    await expect(dialog.getByRole("button", { name: "Change" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Delete" })).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Select image" })).toBeVisible();
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2ioAAAAASUVORK5CYII=", "base64");
    await dialog.locator('input[type="file"]').setInputFiles({ name: "image.png", mimeType: "image/png", buffer: png });
    await expect(dialog.getByRole("img", { name: `Profile ${media}` })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Change" })).toBeEnabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
    await dialog.getByRole("button", { name: "Delete" }).click();
    await expect(dialog.getByRole("button", { name: "Select image" })).toBeVisible();
  });
}
