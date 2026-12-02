import { test, expect } from "@playwright/test";
import { mockOpenCodeStream } from "./helpers/opencode-stream";

declare global { interface Window { readerSpeechCalls: { lang: string; voice: string }[] } }

test("Language automatically picks one matching voice for each supported language", async ({ page }) => {
  const mock = await mockOpenCodeStream(page);
  await page.addInitScript(() => {
    window.readerSpeechCalls = [];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { configurable: true, value: class {
      text: string; lang = ""; voice = null;
      constructor(text: string) { this.text = text; }
    } });
    Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => ["en-US", "vi-VN", "zh-CN", "ja-JP", "ko-KR"].map(lang => ({ lang, name: lang, default: lang === "en-US" })),
      cancel() {},
      speak(utterance: SpeechSynthesisUtterance) { window.readerSpeechCalls.push({ lang: utterance.lang, voice: utterance.voice!.lang }); },
    } });
  });
  try {
    await page.goto("/novels/lord-of-the-mysteries/1");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Reader settings", exact: true });
    await expect(dialog.getByText("Progress indicator", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("switch", { name: "Progress bar", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("switch", { name: "Text-to-speech", exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: /fullscreen/i })).toHaveCount(0);
    await expect(dialog.getByRole("combobox")).toHaveCount(1);
    const expected: { lang: string; voice: string }[] = [];
    for (const [language, locale] of [["vi", "vi-VN"], ["en", "en-US"], ["zh-CN", "zh-CN"], ["ja", "ja-JP"], ["ko", "ko-KR"]]) {
      await dialog.getByLabel("Language", { exact: true }).selectOption(language);
      await expect(dialog.locator(".reader-translation [role=status]")).toHaveText("");
      await dialog.getByRole("button", { name: "Close settings", exact: true }).click();
      await page.getByRole("button", { name: "Listen", exact: true }).click();
      expected.push({ lang: locale, voice: locale });
      await expect.poll(() => page.evaluate(() => window.readerSpeechCalls)).toEqual(expected);
      await page.getByRole("button", { name: "Stop listening", exact: true }).click();
      await page.getByRole("button", { name: "Settings", exact: true }).click();
    }
    await page.evaluate(() => Object.defineProperty(window, "speechSynthesis", { configurable: true, value: {
      getVoices: () => [{ lang: "en-US", name: "English", default: true }], cancel() {},
      speak() { throw Error("Must not speak Korean using an English voice"); },
    } }));
    await dialog.getByRole("button", { name: "Close settings", exact: true }).click();
    await expect(page.getByRole("button", { name: "Fullscreen", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Listen", exact: true }).click();
    await expect(page.getByText("No Korean voice is available on this device.", { exact: true })).toBeVisible();
  } finally { await mock.close(); }
});
