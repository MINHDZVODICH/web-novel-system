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
const editor = `/author/works/${id}/write/opening`;
async function accept(page: import("@playwright/test").Page) {
  await page.getByRole("checkbox", { name: /I have read/ }).check();
}
test("private corrections persist without changing reader content, then publish explicitly", async ({
  page,
  context,
}, info) => {
  await seed(page, [manuscript({ status: "completed" })]);
  await login(page, editor);
  const reader = await context.newPage();
  await reader.goto(`/novels/${id}/1`);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("A private correction");
  await page
    .getByLabel("Chapter content", { exact: true })
    .fill(body + " This sentence is private.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Readers continue");
  let chapter = (await saved(page)).books[0].chapters[0];
  expect(chapter.state).toBe("draft");
  expect(chapter.publishedVersion.title).toBe("The first light");
  await expect(reader.locator(".novel-text")).not.toContainText(
    "This sentence is private",
  );
  await page.reload();
  await expect(page.getByLabel("Chapter title", { exact: true })).toHaveValue(
    "A private correction",
  );
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/fix2-editor-${info.project.name}.png`,
  );
  await page.goto(`/author/works/${id}`);
  await expect(page.locator(".studio-chapter-row")).toContainText("draft");
  await expect(page.locator(".studio-chapter-row")).not.toContainText(
    "characters",
  );
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/fix2-chapters-${info.project.name}.png`,
  );
  await page.getByRole("link", { name: "Continue draft" }).click();
  await accept(page);
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "published successfully",
  );
  await expect(reader.locator(".novel-text")).toContainText(
    "This sentence is private",
  );
  chapter = (await saved(page)).books[0].chapters[0];
  expect(chapter.state).toBe("published");
  expect(chapter.publishedVersion.title).toBe("A private correction");
  await reader.close();
});

test("queued publication freezes content, blocks Save with a message and can be cancelled", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, editor);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("Scheduled correction");
  await page
    .getByRole("checkbox", { name: "Publication time (optional)" })
    .check();
  const date = new Date(Date.now() + 3600000);
  await page
    .getByLabel("Publication time", { exact: true })
    .fill(
      new Date(date.getTime() - date.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16),
    );
  await accept(page);
  await page
    .getByRole("button", { name: "Publish later", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cancel scheduled publication" }),
  ).toBeEnabled();
  await expect(
    page.getByLabel("Chapter content", { exact: true }),
  ).toBeDisabled();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".studio-editor-save [role=alert]")).toHaveText(
    "The current version is scheduled for publication.",
  );
  const before = (await saved(page)).books[0].chapters[0];
  expect(before.publishedVersion.title).toBe("The first light");
  expect(before.scheduledVersion.title).toBe("Scheduled correction");
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/fix2-scheduled-${info.project.name}.png`,
  );
  await page.reload();
  await page
    .getByRole("button", { name: "Cancel scheduled publication" })
    .click();
  await expect(page.getByLabel("Chapter title", { exact: true })).toBeEnabled();
  await expect(page.getByLabel("Chapter title", { exact: true })).toHaveValue(
    "Scheduled correction",
  );
  const after = (await saved(page)).books[0].chapters[0];
  expect(after.state).toBe("draft");
  expect(after.scheduledVersion).toBeUndefined();
  expect(after.publishedVersion).toEqual(before.publishedVersion);
});

test("local scheduler publishes the queued version and returns the editor to a clean state", async ({
  page,
}) => {
  await page.clock.install();
  await seed(page);
  await login(page, editor);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("The scheduled light");
  await page
    .getByRole("checkbox", { name: "Publication time (optional)" })
    .check();
  const value = await page.evaluate(() => {
    const d = new Date(Date.now() + 120000);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
  });
  await page.getByLabel("Publication time", { exact: true }).fill(value);
  await accept(page);
  await page
    .getByRole("button", { name: "Publish later", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cancel scheduled publication" }),
  ).toBeVisible();
  await page.clock.fastForward(180000);
  await expect(page.getByRole("status")).toContainText(
    "Chapter published successfully",
  );
  await expect(
    page.getByLabel("Chapter content", { exact: true }),
  ).toBeEnabled();
  await expect(
    page.getByRole("checkbox", { name: "Publication time (optional)" }),
  ).not.toBeChecked();
  const chapter = (await saved(page)).books[0].chapters[0];
  expect(chapter.state).toBe("published");
  expect(chapter.scheduledVersion).toBeUndefined();
  expect(chapter.publishedVersion.title).toBe("The scheduled light");
});

test("reader preview renders unsaved text without saving activity or changing reader preferences", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, editor);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("Unsaved preview title");
  await page
    .getByLabel("Chapter content", { exact: true })
    .fill(body + " Unsaved preview sentence.");
  const before = await page.evaluate(() => ({ ...localStorage }));
  const pending = page.waitForEvent("popup");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = await pending;
  await expect(preview.locator(".novel-text")).toContainText(
    "Unsaved preview sentence",
  );
  await expect(preview.locator(".reader-preview-banner")).toHaveCount(0);
  await expect(preview.getByRole("button", { name: "Close preview", exact: true })).toHaveCount(1);
  await preview.getByRole("button", { name: "Settings", exact: true }).click();
  await preview.getByRole("button", { name: "Sepia", exact: true }).click();
  await preview
    .getByRole("button", { name: "Close settings", exact: true })
    .click();
  await preview.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    preview,
    `.impeccable/review/fix2-preview-${info.project.name}.png`,
  );
  await preview.close();
  expect(await page.evaluate(() => ({ ...localStorage }))).toEqual(before);
  await expect(page.getByLabel("Chapter content", { exact: true })).toHaveValue(
    body + " Unsaved preview sentence.",
  );
});

test("local novel uses shared reader details with real metadata and published chapters only", async ({
  page,
}, info) => {
  const now = new Date().toISOString();
  await seed(page, [
    manuscript({
      chapters: [
        ...manuscript().chapters,
        {
          id: "private",
          number: 2,
          title: "A private draft",
          body,
          state: "draft",
          scheduledAt: "",
          updated: now,
        },
      ],
    }),
  ]);
  await login(page, `/novels/${id}`);
  await expect(page.locator(".detail-metadata")).toContainText("DemoReader");
  await expect(page.locator(".detail-metadata")).toContainText("Language");
  await expect(page.locator(".synopsis")).toContainText("lighthouse keeper");
  await expect(page.locator(".detail-info")).not.toContainText("Shadow Slave");
  await expect(page.locator(".chapter-list")).toContainText("The first light");
  await expect(page.locator(".chapter-list")).not.toContainText(
    "A private draft",
  );
  await page.getByRole("button", { name: "Mark as read", exact: true }).click();
  await page.getByRole("button", { name: "Read", exact: true }).click();
  await expect(page.locator(".chapter-row")).toHaveCount(1);
  await page
    .getByRole("button", { name: "Clear history", exact: true })
    .click();
  await expect(page.locator(".chapter-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".chapter-row")).toHaveCount(1);
  await expect(page.locator(".book-discussion .comment-item")).toHaveCount(0);
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/fix2-detail-${info.project.name}.png`,
  );
  await page.goto(`/novels/${id}/2`);
  await expect(
    page.getByRole("heading", { name: "Chapter unavailable" }),
  ).toBeVisible();
});

test("overdue explicit queues catch up on login, while legacy manual schedules remain private", async ({
  page,
}) => {
  const now = new Date().toISOString();
  const source = manuscript();
  await seed(page, [
    manuscript({
      chapters: [
        {
          ...source.chapters[0],
          state: "scheduled",
          title: "Queued opening",
          publishedVersion: {
            number: 1,
            title: "The first light",
            body,
            publishedAt: now,
          },
          scheduledVersion: {
            number: 1,
            title: "Queued opening",
            body,
            publishAt: new Date(Date.now() - 60000).toISOString(),
            queuedAt: now,
          },
        },
        {
          id: "legacy",
          number: 2,
          title: "Legacy manual schedule",
          body,
          state: "scheduled",
          scheduledAt: new Date(Date.now() - 60000).toISOString(),
          updated: now,
        },
      ],
    }),
  ]);
  await login(page, `/author/works/${id}`);
  await expect
    .poll(async () => (await saved(page)).books[0].chapters[0].state)
    .toBe("published");
  const chapters = (await saved(page)).books[0].chapters;
  expect(chapters[0].publishedVersion.title).toBe("Queued opening");
  expect(chapters[1].state).toBe("scheduled");
  expect(chapters[1].publishedVersion).toBeUndefined();
});

test("chapter management centers independent state and action columns for all labels", async ({
  page,
}, info) => {
  const now = new Date().toISOString();
  await seed(page, [
    manuscript({
      chapters: [
        manuscript().chapters[0],
        ...["draft", "scheduled", "pending"].map((state, i) => ({
          id: `chapter-${i}`,
          number: i + 2,
          title: `Another harbor chapter ${i + 2}`,
          body,
          state,
          scheduledAt: "",
          updated: now,
        })),
      ],
    }),
  ]);
  await login(page, `/author/works/${id}`);
  await expect(page.locator(".studio-chapter-row")).toHaveCount(4);
  for (const selector of [".studio-chapter-state", ".studio-chapter-action"]) {
    const centers = await page.locator(selector).evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return r.x + r.width / 2;
      }),
    );
    expect(Math.max(...centers) - Math.min(...centers)).toBeLessThan(1);
  }
  await capture(
    page,
    `.impeccable/review/fix2-chapters-${info.project.name}.png`,
  );
});

test("local novel discussions and ratings persist and open the correct review route", async ({
  page,
}) => {
  await seed(page);
  await login(page, `/novels/${id}`);
  await page.getByRole("button", { name: "Rate", exact: true }).click();
  await page.getByLabel("Rating", { exact: true }).fill("8");
  await page.getByRole("button", { name: "Save rating", exact: true }).click();
  await expect(page.locator(".detail-stats")).toContainText("8.0");
  await page
    .getByLabel("Comment content", { exact: true })
    .fill("A comment belonging only to this local novel.");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.locator(".book-discussion")).toContainText(
    "A comment belonging only to this local novel.",
  );
  await page.getByRole("button", { name: /Reviews \(0\)/ }).click();
  await page
    .getByRole("button", { name: "Write a review", exact: true })
    .click();
  await page.getByLabel("Review title").fill("A harbor review");
  await page.getByLabel("Review rating").fill("9");
  await page
    .getByLabel("Review content")
    .fill("A local review of the lighthouse story with enough detail to save.");
  await page.getByRole("button", { name: "Post review", exact: true }).click();
  await expect(page.getByRole("heading", { name: "A harbor review", exact: true })).toBeVisible();
  const link = page.locator(".review-body-link").filter({ hasText: "A local review of the lighthouse story" });
  await expect(link).toHaveAttribute(
    "href",
    new RegExp(`/novels/${id}/reviews/local-`),
  );
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/novels/${id}/reviews/local-`));
  await expect(page.locator(".post-page")).toContainText(
    "A local review of the lighthouse story",
  );
  await page.reload();
  await expect(page.locator(".post-page")).toContainText(
    "A local review of the lighthouse story",
  );
});
