import { test, expect } from "@playwright/test";

declare global { interface Window { readerVolumeCalls: number[] } }

test("Volume follows Language, persists, and controls speech including mute", async ({ page }) => {
  await page.addInitScript(() => {
    window.readerVolumeCalls = [];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class {
      text: string; lang = ""; voice = null; volume = 1;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => [{ lang: "en-US", name: "English", default: true }],
      cancel() {},
      speak(utterance: SpeechSynthesisUtterance) { window.readerVolumeCalls.push(utterance.volume); },
    } });
  });
  await page.goto("/novels/lord-of-the-mysteries/1");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Reader settings", exact: true });
  const volume = dialog.getByRole("slider", { name: "Volume", exact: true });
  await expect(volume).toHaveValue("100");
  expect(await volume.evaluate(el => el.closest("label")?.previousElementSibling?.classList.contains("reader-translation"))).toBe(true);
  await volume.focus();
  await volume.press("Home");
  for (let i = 0; i < 7; i++) await volume.press("ArrowRight");
  await expect(volume).toHaveValue("35");
  await page.reload();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(volume).toHaveValue("35");
  await dialog.getByRole("button", { name: "Close settings", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.readerVolumeCalls)).toEqual([0.35]);
  await page.getByRole("button", { name: "Stop listening", exact: true }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await volume.press("Home");
  await expect(volume).toHaveValue("0");
  await dialog.getByRole("button", { name: "Close settings", exact: true }).click();
  await page.getByRole("button", { name: "Listen", exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.readerVolumeCalls)).toEqual([0.35, 0]);
});
