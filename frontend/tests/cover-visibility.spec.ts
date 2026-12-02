import { test, expect, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import {
  body,
  id,
  manuscript,
  seed,
  login,
  saved,
  capture,
} from "./helpers/author";
test.setTimeout(90000);
async function upload(page: Page, width = 600, height = 800) {
  const png = await page.evaluate(
    ({ width, height }) => {
      const c = document.createElement("canvas");
      c.width = width;
      c.height = height;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#245EC7";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "48px sans-serif";
      ctx.fillText("Harbor", 60, 100);
      return c.toDataURL("image/png").split(",")[1];
    },
    { width, height },
  );
  await page
    .getByLabel("Upload cover", { exact: true })
    .setInputFiles({
      name: `cover-${width}.png`,
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
  await expect(
    page.getByText(`cover-${width}.png`, { exact: true }),
  ).toBeVisible();
}
async function modalCapture(page: Page, path: string) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path });
}
test("new Draft visibility is locked Private through creation and saving, then unlocks Public on first publication", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, "/author/new");
  const visibility = page.getByLabel("Visibility", { exact: true });
  await expect(visibility).toBeDisabled();
  await expect(visibility).toHaveValue("private");
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("A private new harbor");
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill("A keeper follows the final light into the harbor beyond the sea.");
  await page.getByRole("checkbox", { name: "Action", exact: true }).check();
  await upload(page);
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/cover-private-create-${info.project.name}.png`,
  );
  await page.getByRole("button", { name: "Create novel", exact: true }).click();
  await expect(page).toHaveURL(/\/author\?notice=created/);
  const created = (await saved(page)).books.find(
    (b: { title: string }) => b.title === "A private new harbor",
  );
  expect(created.visibility).toBe("private");
  expect(created.status).toBe("draft");
  expect(created.publicationVisibility).toBe("public");
  await page.goto(`/author/works/${created.id}`);
  await expect(page.locator(".studio-visibility")).toHaveText("Private");
  await expect(
    page.getByRole("button", { name: "Private", exact: true }),
  ).toBeDisabled();
  await capture(
    page,
    `.impeccable/review/cover-private-manage-${info.project.name}.png`,
  );
  await page
    .getByRole("link", { name: "Write new chapter", exact: true })
    .click();
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("The first light");
  await page.getByLabel("Chapter content", { exact: true }).fill(body);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved privately");
  expect(
    (await saved(page)).books.find((b: { id: string }) => b.id === created.id)
      .visibility,
  ).toBe("private");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "published successfully",
  );
  const published = (await saved(page)).books.find(
    (b: { id: string }) => b.id === created.id,
  );
  expect(published.status).toBe("releasing");
  expect(published.visibility).toBe("public");
  expect(published.publicationVisibility).toBeUndefined();
  await page.getByRole("link", { name: "Back to novel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Hide novel", exact: true }),
  ).toBeEnabled();
});

test("legacy Only me Draft retains its Hidden preference through scheduled first publication", async ({
  page,
}) => {
  await page.clock.install();
  await seed(page, [
    manuscript({ visibility: "private", status: "draft", chapters: [] }),
  ]);
  await login(page, `/author/works/${id}/write`);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("A hidden first light");
  await page.getByLabel("Chapter content", { exact: true }).fill(body);
  await page
    .getByRole("checkbox", { name: "Publication time (optional)" })
    .check();
  const date = await page.evaluate(() => {
    const d = new Date(Date.now() + 120000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  });
  await page.getByLabel("Publication time", { exact: true }).fill(date);
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish later", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cancel scheduled publication" }),
  ).toBeVisible();
  let book = (await saved(page)).books[0];
  expect(book.visibility).toBe("private");
  expect(book.publicationVisibility).toBe("hidden");
  await page.clock.fastForward(180000);
  await expect(page.getByRole("status")).toContainText(
    "published successfully",
  );
  book = (await saved(page)).books[0];
  expect(book.visibility).toBe("hidden");
  expect(book.status).toBe("releasing");
});

test("cover preview opens a centered fixed-size lightbox in Create and Manage without submitting forms", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, "/author/new");
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("Unsaved lightbox title");
  await upload(page);
  const before = await saved(page);
  const trigger = page.getByRole("button", {
    name: "Enlarge cover",
    exact: true,
  });
  await trigger.click();
  const dialog = page.getByRole("dialog", {
    name: "Enlarged cover",
    exact: true,
  });
  await expect(dialog).toBeVisible();
  const first = await dialog
    .locator(".studio-cover-lightbox-frame")
    .boundingBox();
  expect(first).not.toBeNull();
  const viewport = page.viewportSize()!;
  expect(
    Math.abs(first!.x + first!.width / 2 - viewport.width / 2),
  ).toBeLessThan(1);
  expect(
    Math.abs(first!.y + first!.height / 2 - viewport.height / 2),
  ).toBeLessThan(1);
  await dialog.locator("img").click();
  await expect(dialog).toBeVisible();
  await mkdir(".impeccable/review", { recursive: true });
  await modalCapture(
    page,
    `.impeccable/review/cover-lightbox-create-${info.project.name}.png`,
  );
  await page.getByRole("button", { name: "Close enlarged cover" }).click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await upload(page, 1200, 1200);
  await trigger.click();
  const second = await dialog
    .locator(".studio-cover-lightbox-frame")
    .boundingBox();
  expect(second!.width).toBe(first!.width);
  expect(second!.height).toBe(first!.height);
  await dialog.click({ position: { x: 8, y: 8 } });
  await expect(dialog).not.toBeVisible();
  await trigger.click();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  expect(await saved(page)).toEqual(before);
  await expect(page.getByLabel("Novel title", { exact: true })).toHaveValue(
    "Unsaved lightbox title",
  );
  await page.goto(`/author/works/${id}`);
  await page
    .getByRole("tab", { name: "Novel details", exact: true })
    .click();
  await page.getByRole("textbox").first().fill("An unsaved managed title");
  await page
    .getByRole("button", { name: "Enlarge cover", exact: true })
    .click();
  await expect(dialog).toBeVisible();
  await modalCapture(
    page,
    `.impeccable/review/cover-lightbox-manage-${info.project.name}.png`,
  );
  await dialog.click({ position: { x: 8, y: 8 } });
  await expect(dialog).not.toBeVisible();
  expect(await saved(page)).toEqual(before);
  await expect(page.getByRole("textbox").first()).toHaveValue(
    "An unsaved managed title",
  );
});

test("novel home omits local-author shelf for members and guests while keeping the catalog", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, "/novels");
  await expect(
    page.getByRole("heading", { name: "Trending", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "From local authors", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Harbor manuscript", exact: true }),
  ).toHaveCount(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
  await expect.poll(() => page.locator(".novel-home-section img").first().evaluate(img => (img as HTMLImageElement).complete)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: `.impeccable/review/cover-home-${info.project.name}.png` });
  await page.evaluate(() => {
    localStorage.removeItem("chikari-local-account");
    window.dispatchEvent(new Event("chikari-account"));
  });
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "From local authors", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Trending", exact: true }),
  ).toBeVisible();
});
