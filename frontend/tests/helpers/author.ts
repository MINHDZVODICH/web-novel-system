import { expect, type Page } from "@playwright/test";
export const id = "local-11111111-1111-4111-8111-111111111111";
export const body =
  "A lighthouse keeper follows a distant light through the rain and returns to the harbor. ".repeat(
    8,
  );
export function manuscript(extra: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  return {
    id,
    owner: "demo-reader",
    author: "DemoReader",
    title: "Harbor manuscript",
    description:
      "A lighthouse keeper follows the last light into an unfamiliar harbor.",
    cover: "/assets/public/series-3536-cover_400.webp",
    genres: ["action"],
    planned: 20,
    language: "English",
    visibility: "public",
    status: "releasing",
    warning: "",
    created: now,
    updated: now,
    chapters: [
      {
        id: "opening",
        number: 1,
        title: "The first light",
        body,
        state: "published",
        scheduledAt: "",
        final: false,
        updated: now,
      },
    ],
    ...extra,
  };
}
export async function seed(page: Page, books = [manuscript()]) {
  await page.addInitScript((data) => {
    if (!localStorage.getItem("chikari-author-v1"))
      localStorage.setItem(
        "chikari-author-v1",
        JSON.stringify({ version: 1, enabled: ["demo-reader"], books: data }),
      );
  }, books);
}
export async function login(
  page: Page,
  next = "/author",
  username = "DemoReader",
) {
  await page.goto("/login?next=" + encodeURIComponent(next));
  await page.getByLabel("Username or email").fill(username);
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL(next);
}
export async function saved(page: Page) {
  return page.evaluate(() =>
    JSON.parse(localStorage.getItem("chikari-author-v1")!),
  );
}
export async function capture(page: Page, path: string) {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.screenshot({ path, fullPage: true });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
}
