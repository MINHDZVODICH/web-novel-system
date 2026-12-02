import { test, expect } from "@playwright/test";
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
const uuid = (n: number) =>
  `local-${String(n).padStart(8, "0")}-1111-4111-8111-111111111111`;
const draft = (n: number, title: string, created: string) =>
  manuscript({ id: uuid(n), title, created, status: "draft", chapters: [] });
async function cover(page: import("@playwright/test").Page) {
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 600;
    c.height = 800;
    c.getContext("2d")!.fillRect(0, 0, 600, 800);
    return c.toDataURL("image/png").split(",")[1];
  });
  await page
    .getByLabel("Upload cover", { exact: true })
    .setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    });
  await expect(page.getByText("cover.png", { exact: true })).toBeVisible();
}

test("creation validates fields without saving and prioritizes a new empty novel in All statuses", async ({
  page,
}, info) => {
  await seed(page, [
    draft(2, "An older draft", "2026-01-01T00:00:00Z"),
    manuscript({ title: "A published story" }),
  ]);
  await login(page, "/author/new");
  const before = await saved(page);
  await expect(
    page.getByRole("button", { name: "Save draft", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /I have read/ })).toHaveCount(
    0,
  );
  await expect(page.getByLabel("First chapter", { exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole("list", { name: "Progress" })).toHaveCount(0);
  await page.getByRole("button", { name: "Create novel", exact: true }).click();
  await expect(page.getByLabel("Novel title", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  expect(await saved(page)).toEqual(before);
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("Zebra's new harbor");
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill(
      "A keeper follows the final light into a quiet harbor beyond the sea.",
    );
  await page.getByRole("checkbox", { name: "Adventure", exact: true }).check();
  await page.getByRole("checkbox", { name: "Violence", exact: true }).check();
  await cover(page);
  await expect(page.getByRole("complementary", { name: "Novel preview" })).toHaveCount(0);
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/create-simple-${info.project.name}.png`,
  );
  await page.getByRole("button", { name: "Create novel", exact: true }).click();
  await expect(page).toHaveURL(/\/author\?notice=created/);
  await expect(page.getByLabel("Filter novels by status")).toHaveValue("all");
  await expect(page.locator(".studio-directory-row").first()).toContainText(
    "Zebra's new harbor",
  );
  const created = (await saved(page)).books.find(
    (b: { title: string }) => b.title === "Zebra's new harbor",
  );
  expect(created.chapters).toEqual([]);
  expect(created.status).toBe("draft");
  expect(created.creationComplete).toBe(true);
  await capture(
    page,
    `.impeccable/review/create-priority-${info.project.name}.png`,
  );
  await page.reload();
  await expect(page.locator(".studio-directory-row").first()).toContainText(
    "Zebra's new harbor",
  );
  await page
    .getByRole("checkbox", { name: "Select A published story", exact: true })
    .check();
  await expect(page.locator(".studio-directory-row").first()).toContainText(
    "A published story",
  );
  await expect(page.locator(".studio-directory-row").nth(1)).toContainText(
    "Zebra's new harbor",
  );
});

test("creation failure preserves entered metadata and creates no partial record", async ({
  page,
}) => {
  await seed(page);
  await login(page, "/author/new");
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("A preserved novel");
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill("The keeper returns to a harbor where the lighthouse has gone dark.");
  await page.getByRole("checkbox", { name: "Action", exact: true }).check();
  await cover(page);
  const before = await saved(page);
  await page.evaluate(() => {
    const old = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "chikari-author-v1")
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      old.call(this, k, v);
    };
  });
  await page.getByRole("button", { name: "Create novel", exact: true }).click();
  await expect(page.locator(".studio-content [role=alert]")).toContainText(
    "quota",
  );
  expect(await saved(page)).toEqual(before);
  await expect(page.getByLabel("Novel title", { exact: true })).toHaveValue(
    "A preserved novel",
  );
  await expect(page).toHaveURL("/author/new");
});

test("zero published chapters force Draft, forbid status changes and block guest and other-reader discovery and direct routes", async ({
  page,
}) => {
  const book = manuscript({
    title: "A private unpublished harbor",
    status: "releasing",
    chapters: [{ ...manuscript().chapters[0], state: "draft" }],
  });
  await seed(page, [book]);
  await login(page, `/author/works/${id}`);
  await expect(page.locator(".studio-heading")).toContainText("Draft");
  await expect(
    page.getByRole("button", { name: "Change status", exact: true }),
  ).toBeDisabled();
  await page.goto(`/author/works/${id}/write/opening`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved privately");
  expect((await saved(page)).books[0].status).toBe("draft");
  await expect(
    page.getByRole("link", { name: "Back to novel", exact: true }),
  ).toHaveAttribute("href", `/author/works/${id}`);
  await page.evaluate(() => {
    localStorage.removeItem("chikari-local-account");
    window.dispatchEvent(new Event("chikari-account"));
  });
  for (const path of [
    `/novels/${id}`,
    `/novels/${id}/1`,
    `/novels/${id}/reviews/local-123`,
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: "Novel unavailable", exact: true }),
    ).toBeVisible();
    await expect(page.getByText(book.title, { exact: true })).toHaveCount(0);
  }
  await page.goto("/search?medium=novel&q=" + encodeURIComponent(book.title));
  await expect(
    page.getByRole("heading", { name: "No series found" }),
  ).toBeVisible();
  await page.goto("/novels");
  await expect(
    page.getByRole("link", { name: book.title, exact: true }),
  ).toHaveCount(0);
  await page.goto("/signup");
  await page.getByLabel("Username", { exact: true }).fill("AnotherReader");
  await page.getByLabel("Email", { exact: true }).fill("another@example.com");
  await page.getByLabel("Password", { exact: true }).fill("Demo123!");
  await page.getByLabel("Confirm password", { exact: true }).fill("Demo123!");
  await page
    .getByRole("button", { name: "Create account", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Local account created");
  await login(page, `/novels/${id}`, "AnotherReader");
  await expect(
    page.getByRole("heading", { name: "Novel unavailable", exact: true }),
  ).toBeVisible();
  await page.goto("/search?medium=novel&q=" + encodeURIComponent(book.title));
  await expect(
    page.getByRole("heading", { name: "No series found" }),
  ).toBeVisible();
});

test("preview shows chapter number and a close button beside the novel title", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, `/author/works/${id}/write/opening`);
  await page
    .getByLabel("Chapter content", { exact: true })
    .fill(body + " This is unsaved.");
  const before = await page.evaluate(() => ({ ...localStorage }));
  const pending = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = await pending;
  await expect(preview.locator(".novel-text")).toContainText("This is unsaved");
  await expect(preview.locator(".reader-preview-banner")).toHaveCount(0);
  await expect(
    preview.getByText(/Reading activity is not recorded/),
  ).toHaveCount(0);
  const close = preview.getByRole("button", {
    name: "Close preview",
    exact: true,
  });
  await expect(close).toHaveCount(1);
  await expect(preview.locator(".novel-chapter-heading > p")).toContainText("Chapter 1");
  const titleBox = (await preview.locator(".novel-chapter-heading h1").boundingBox())!;
  const closeBox = (await close.boundingBox())!;
  expect(Math.abs(titleBox.y - closeBox.y)).toBeLessThan(12);
  expect(closeBox.x).toBeGreaterThan(titleBox.x);
  await capture(
    preview,
    `.impeccable/review/create-preview-${info.project.name}.png`,
  );
  await close.click();
  await expect.poll(() => preview.isClosed()).toBe(true);
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
  await page.goto(`/novels/${id}`);
  await expect(page.locator(".detail-metadata")).toContainText("Language");
  await capture(
    page,
    `.impeccable/review/create-reader-${info.project.name}.png`,
  );
});
