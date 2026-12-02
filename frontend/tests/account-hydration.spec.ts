import { test, expect } from "@playwright/test";

test("remembered admin hydrates without rebuilding the page", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("chikari-local-account", JSON.stringify({
      id: "demo-admin", username: "Admin", email: "admin@local.test", role: "admin",
    }));
  });
  await page.goto("/");
  const panel = page.locator(".password-dialog");
  await expect(panel.getByText("Demo admin credentials are fixed in this frontend preview.")).toBeAttached();
  await page.reload();
  await expect(panel.getByText("Demo admin credentials are fixed in this frontend preview.")).toBeAttached();
  await expect(panel.locator("form")).toHaveCount(0);
  expect(errors.filter(error => /hydrat|script tag|server rendered HTML/i.test(error))).toEqual([]);
});
