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

test("create an empty novel with more than three genres, return to My novels and write its first chapter", async ({
  page,
}, info) => {
  await login(page);
  await page.getByRole("button", { name: "Enable My novels" }).click();
  await page
    .getByRole("link", { name: "Create your first novel", exact: true })
    .click();
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("Across the quiet sea");
  for (const name of ["Action", "Adventure", "Comedy", "Drama"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page
    .getByLabel("Synopsis", { exact: true })
    .fill(
      "A lighthouse keeper sails across the quiet sea looking for a forgotten harbor.",
    );
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 800;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#245EC7";
    ctx.fillRect(0, 0, 600, 800);
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.getByLabel("Upload cover", { exact: true }).setInputFiles({
    name: "cover.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  await page.getByRole("checkbox", { name: "Violence", exact: true }).check();
  await expect(page.getByLabel("First chapter", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Save draft", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Create novel", exact: true }).click();
  await expect(page).toHaveURL(/\/author\?notice=created/);
  await expect(page.getByRole("status")).toContainText("Novel created successfully");
  const created = (await saved(page)).books[0];
  expect(created.chapters).toEqual([]);
  expect(created.status).toBe("draft");
  await page.getByRole("link", { name: "Manage novel", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Change status", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Write new chapter", exact: true }).click();
  await expect(page.getByLabel("Chapter content", { exact: true })).toHaveValue("");
  await page.getByLabel("Chapter content", { exact: true }).fill(body);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("The first journey");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Chapter published successfully",
  );
  await page
    .getByRole("link", { name: "Read published chapter", exact: true })
    .click();
  await expect(page.locator(".reader-content")).toContainText(
    "A lighthouse keeper",
  );
  await page.goto("/author");
  await expect(
    page.getByRole("link", { name: "Across the quiet sea", exact: true }),
  ).toHaveAttribute("href", /\/novels\/local-/);
  await mkdir(".impeccable/review", { recursive: true });
  await capture(page, `.impeccable/review/my-novels-${info.project.name}.png`);
});

test("chapter drafts reload, reject duplicate titles and validate schedule bounds without wizard steps", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, `/author/works/${id}/write`);
  await expect(page.getByLabel("Chapter number", { exact: true })).toHaveValue(
    "2",
  );
  await page.getByLabel("Chapter title", { exact: true }).fill("Second light");
  await page.getByLabel("Chapter content", { exact: true }).fill(body);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Saved privately");
  await page.reload();
  await expect(page.getByLabel("Chapter title", { exact: true })).toHaveValue(
    "Second light",
  );
  await page.getByRole("checkbox", { name: "Publication time (optional)" }).check();
  await page.getByLabel("Publication time", { exact: true }).fill("2020-01-01T12:00");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish later", exact: true })
    .click();
  await expect(page.locator(".studio-content [role=alert]")).toContainText(
    "time in the future",
  );
  const later = new Date(Date.now() + 86400000);
  const value = new Date(later.getTime() - later.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
  await page.getByLabel("Publication time", { exact: true }).fill(value);
  await page
    .getByRole("button", { name: "Publish later", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Publication scheduled");
  await page.getByRole("button", { name: "Cancel scheduled publication" }).click();
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("The first light");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.locator(".studio-content [role=alert]")).toContainText(
    "already exists",
  );
  await page.getByLabel("Chapter title", { exact: true }).fill("Second light");
  await expect(page.locator(".studio-content [role=alert]")).toHaveCount(0);
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/chapter-editor-${info.project.name}.png`,
  );
});

test("storage failures preserve manuscript and unsaved chapter edits", async ({
  page,
}) => {
  await seed(page);
  await login(page, `/author/works/${id}/write/opening`);
  const before = await saved(page);
  await page.evaluate(() => {
    const old = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "chikari-author-v1")
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      return old.call(this, k, v);
    };
  });
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("Unsaved replacement");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page.getByRole("button", { name: "Publish chapter", exact: true }).click();
  await expect(page.locator(".studio-content [role=alert]")).toContainText(
    "quota",
  );
  expect(await saved(page)).toEqual(before);
  await expect(page.getByLabel("Chapter title", { exact: true })).toHaveValue(
    "Unsaved replacement",
  );
});

test("corrupt storage and another owner never become editable", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem("chikari-author-v1", "{broken"),
  );
  await login(page);
  await page.getByRole("button", { name: "Enable My novels" }).click();
  await expect(page.locator(".studio-content [role=alert]")).toBeVisible();
  expect(
    await page.evaluate(() => localStorage.getItem("chikari-author-v1")),
  ).toBe("{broken");
});

test("author ownership is isolated between local accounts", async ({
  page,
}) => {
  await seed(page, [manuscript({ owner: "another-reader" })]);
  await login(page, `/author/works/${id}`);
  await expect(
    page.getByRole("heading", { name: "Novel not found", exact: true }),
  ).toBeVisible();
});
