import { test, expect, type Locator } from "@playwright/test";
import { contrastRatio, readableTextColor, parseSettings, defaults } from "../components/public/reader-types";

test("automatic colors meet 4.5 contrast across light, dark and midtone backgrounds", () => {
  expect(contrastRatio("#000000", "#ffffff")).toBe(21);
  expect(readableTextColor("#ffffff", "#252a31")).toBe("#252a31");
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    const background = "#" + [r, g, b].map(n => n.toString(16).padStart(2, "0")).join("");
    expect(contrastRatio(background, readableTextColor(background, "#777777"))).toBeGreaterThanOrEqual(4.5);
  }
  expect(parseSettings(JSON.stringify({ background: "#000000", textColor: "#000000" })).textColor).not.toBe("#000000");
  expect(parseSettings(JSON.stringify({ background: "#000000", textColor: "#000000", autoTextColor: false })).textColor).toBe("#000000");
});

async function color(input: Locator, value: string) {
  await input.evaluate((el, hex) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(el, hex);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, value);
}

test("background changes adjust text, manual choice disables auto, and preferences persist", async ({ page }) => {
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Reader settings", exact: true });
  const auto = dialog.getByRole("switch", { name: "Auto text color", exact: true });
  const background = dialog.getByLabel("Background color", { exact: true });
  const text = dialog.getByLabel("Text color", { exact: true });
  await expect(auto).toHaveAttribute("aria-checked", "true");
  await expect(dialog.locator('input[type="file"]')).toHaveCount(0);
  await color(background, "#000000");
  await expect(text).toHaveValue("#f4f7fb");
  await color(text, "#777777");
  await expect(auto).toHaveAttribute("aria-checked", "false");
  await color(background, "#ffffff");
  await expect(text).toHaveValue("#777777");
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(auto).toHaveAttribute("aria-checked", "false");
  await expect(text).toHaveValue("#777777");
  await auto.click();
  await expect(text).toHaveValue("#252a31");
  await dialog.getByRole("button", { name: "Sepia", exact: true }).click();
  await expect(text).toHaveValue("#43372b");
  await dialog.getByRole("button", { name: "Reset settings", exact: true }).click();
  await expect(auto).toHaveAttribute("aria-checked", "true");
  await expect(background).toHaveValue(defaults.background);
  await expect(text).toHaveValue(defaults.textColor);
});
