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

test("selected novels are pinned across search, filters and pagination; bulk deletion has one confirmation", async ({
  page,
}, info) => {
  const books = Array.from({ length: 24 }, (_, i) =>
    manuscript({
      id: `local-${String(i + 1).padStart(8, "0")}-1111-4111-8111-111111111111`,
      title: `Harbor ${String(i + 1).padStart(2, "0")}`,
      status: i === 23 ? "completed" : "releasing",
      updated: new Date(Date.now() - i * 86400000).toISOString(),
    }),
  );
  await seed(page, books);
  await login(page);
  await expect(
    page.getByRole("navigation", { name: "Member navigation" }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Author navigation" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByLabel("Search your novels").fill("Harbor 03");
  await page
    .getByRole("checkbox", { name: "Select Harbor 03", exact: true })
    .check();
  await expect(page.getByLabel("Search your novels")).toHaveValue("");
  await expect(
    page.getByRole("navigation", { name: "Novel pages" }),
  ).toContainText("Page 2");
  await expect(page.locator(".studio-directory-row").first()).toContainText(
    "Harbor 03",
  );
  await page.getByLabel("Search your novels").fill("Harbor 24");
  await page
    .getByRole("checkbox", { name: "Select Harbor 24", exact: true })
    .check();
  await page.getByLabel("Filter novels by status").selectOption("releasing");
  await expect(
    page.getByRole("checkbox", { name: "Select Harbor 24", exact: true }),
  ).toBeChecked();
  await expect(
    page.getByRole("button", {
      name: "Delete selected novels (2)",
      exact: true,
    }),
  ).toBeVisible();
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/selected-novels-${info.project.name}.png`,
  );
  await page
    .getByRole("button", { name: "Delete selected novels (2)", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText("Harbor 03");
  await expect(page.getByRole("dialog")).toContainText("Harbor 24");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Cancel", exact: true })
    .click();
  expect((await saved(page)).books).toHaveLength(24);
  await page
    .getByRole("checkbox", { name: "Select Harbor 03", exact: true })
    .uncheck();
  await expect(
    page.getByRole("button", {
      name: "Delete selected novels (1)",
      exact: true,
    }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Delete selected novels (1)", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete selected novels (1)", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("deleted successfully");
  expect((await saved(page)).books).toHaveLength(23);
});

test("legacy private and hidden migrate; visibility updates the header and open reader without a reload", async ({
  page,
  context,
}) => {
  await seed(page, [manuscript({ visibility: "private", hidden: false })]);
  await login(page, `/author/works/${id}`);
  await expect(page.locator(".studio-visibility")).toHaveText("Hidden");
  const reader = await context.newPage();
  await reader.goto(`/novels/${id}`);
  await expect(reader.locator(".local-novel-note").first()).toContainText(
    "Hidden",
  );
  await page.evaluate(() => {
    (window as typeof window & { reviewMarker?: number }).reviewMarker = 42;
  });
  await page.getByRole("button", { name: "Show novel", exact: true }).click();
  await expect(page.locator(".studio-visibility")).toHaveText("Public");
  await expect(reader.locator(".local-novel-note").first()).toContainText(
    "Published on this browser",
  );
  expect(
    await page.evaluate(
      () => (window as typeof window & { reviewMarker?: number }).reviewMarker,
    ),
  ).toBe(42);
  const b = (await saved(page)).books[0];
  expect(b.visibility).toBe("public");
  expect(b.hidden).toBeUndefined();
  await page.getByRole("button", { name: "Hide novel", exact: true }).click();
  await expect(page.locator(".studio-visibility")).toHaveText("Hidden");
  await reader.close();
});

test("status is direct, Back preserves the old value, completion permits edits but blocks new chapters", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, `/author/works/${id}`);
  await page
    .getByRole("button", { name: "Change status", exact: true })
    .click();
  await expect(page.getByText("Choose novel", { exact: true })).toHaveCount(0);
  await page.getByRole("radio", { name: /Completed/ }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "still edit published chapters",
  );
  await capture(
    page,
    `.impeccable/review/status-confirmation-${info.project.name}.png`,
  );
  await page.getByRole("button", { name: "Back", exact: true }).click();
  expect((await saved(page)).books[0].status).toBe("releasing");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("status updated");
  await expect(
    page.getByRole("link", { name: "Write new chapter", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("Corrected first light");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page.getByRole("button", { name: "Publish chapter", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Chapter published successfully");
  await page.goto(`/author/works/${id}/write`);
  await expect(
    page.getByRole("button", { name: "Publish chapter", exact: true }),
  ).toBeDisabled();
  expect((await saved(page)).books[0].chapters).toHaveLength(1);
});

test("genre editing in novel details permits more than three and rejects empty selection", async ({
  page,
}, info) => {
  await seed(page, [
    manuscript({ status: "draft" }),
  ]);
  await login(page, `/author/works/${id}`);
  await page.getByRole("tab", { name: "Novel details", exact: true }).click();
  await expect(page.getByText("Requirements", { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Clear all genres", exact: true })
    .click();
  await page.getByLabel("Novel title", { exact: true }).fill("Changed title");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".studio-form [role=alert]").first()).toContainText(
    "at least one",
  );
  expect((await saved(page)).books[0].title).toBe("Harbor manuscript");
  for (const name of ["Action", "Adventure", "Comedy", "Drama", "Fantasy"])
    await page.getByRole("checkbox", { name, exact: true }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("details saved");
  expect((await saved(page)).books[0].genres).toHaveLength(5);
  expect(
    await page
      .locator(".studio-genres > div")
      .evaluate((element) => element.scrollHeight <= element.clientHeight + 1),
  ).toBe(true);
  await capture(page, `.impeccable/review/genres-${info.project.name}.png`);
  await page.reload();
  await page.getByRole("tab", { name: "Novel details", exact: true }).click();
  await expect(
    page.getByRole("checkbox", { name: "Fantasy", exact: true }),
  ).toBeChecked();
});

test("details save warnings and link to the novel preview", async ({
  page,
}, info) => {
  await seed(page);
  await login(page, `/author/works/${id}`);
  await page.getByRole("tab", { name: "Novel details", exact: true }).click();
  await expect(
    page.getByRole("link", { name: "Reader preview", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Manage genres separately", exact: true }),
  ).toHaveCount(0);
  await page
    .getByLabel("Novel title", { exact: true })
    .fill("A changed harbor");
  await page.getByRole("checkbox", { name: "Violence", exact: true }).check();
  await expect(page.getByRole("complementary", { name: "Novel preview" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Preview", exact: true })).toHaveAttribute("href", `/novels/${id}`);
  expect((await saved(page)).books[0].title).toBe("Harbor manuscript");
  await mkdir(".impeccable/review", { recursive: true });
  await capture(
    page,
    `.impeccable/review/novel-details-${info.project.name}.png`,
  );
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("details saved");
  expect((await saved(page)).books[0].warningTags).toEqual(["violence"]);
  await page.goto(`/novels/${id}`);
  await expect(page.getByText(/This novel contains violence/)).toBeVisible();
});

test("new public chapters notify automatically once; hidden drafts and editing never notify again", async ({
  page,
}) => {
  await seed(page, [
    manuscript({ visibility: "hidden", chapters: [], status: "draft" }),
  ]);
  await login(page, `/author/works/${id}/write`);
  await page.evaluate(() =>
    localStorage.setItem(
      "chikari-member:other-reader",
      JSON.stringify({ followed: ["DemoReader"], notifications: [] }),
    ),
  );
  await page.getByLabel("Chapter title", { exact: true }).fill("New arrival");
  await page.getByLabel("Chapter content", { exact: true }).fill(body);
  await expect(
    page.getByRole("checkbox", { name: "Notify followers", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("checkbox", { name: /final chapter/ }),
  ).toHaveCount(0);
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "published successfully",
  );
  const count = () =>
    page.evaluate(
      () =>
        JSON.parse(localStorage.getItem("chikari-member:other-reader")!)
          .notifications.length,
    );
  expect(await count()).toBe(0);
  await page.goto(`/author/works/${id}`);
  await page.getByRole("button", { name: "Show novel", exact: true }).click();
  await expect(page.locator(".studio-visibility")).toHaveText("Public");
  expect(await count()).toBe(1);
  await page.getByRole("link", { name: "Edit", exact: true }).click();
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("New arrival corrected");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page.getByRole("button", { name: "Publish chapter", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("Chapter published successfully");
  expect(await count()).toBe(1);
  await page.goto(`/author/works/${id}`);
  await page.getByRole("button", { name: "Hide novel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Show novel", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show novel", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Hide novel", exact: true }),
  ).toBeVisible();
  expect(await count()).toBe(1);
});

test("delete cleans cross-account references, preserves unrelated votes and has no typed-title step", async ({
  page,
}) => {
  await seed(page);
  await login(page, `/author/works/${id}`);
  await page.evaluate((id) => {
    for (const owner of ["demo-reader", "other-reader"])
      localStorage.setItem(
        "chikari-member:" + owner,
        JSON.stringify({
          bookmarks: {
            ["novel:" + id]: { status: "Reading" },
            unrelated: { status: "Planning" },
          },
          posts: [
            { id: 1, scope: "/novels/" + id, body: "comment" },
            { id: 2, scope: "/chat", body: "keep" },
          ],
          votes: { ["/novels/" + id + ":1"]: 1, "/chat:1": 1 },
          saved: ["post:1"],
          lists: [{ keys: ["novel:" + id, "unrelated"] }],
          notifications: [{ href: "/novels/" + id + "/1" }],
        }),
      );
    localStorage.setItem(
      "chikari-reading-history",
      JSON.stringify([
        { key: "novel:" + id, slug: id },
        { key: "unrelated", slug: "keep" },
      ]),
    );
  }, id);
  await page.getByRole("button", { name: "Delete novel", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("textbox")).toHaveCount(0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete novel", exact: true })
    .click();
  await expect(page).toHaveURL(/\/author\?notice=deleted/);
  const all = await page.evaluate(() =>
    Object.fromEntries(Object.entries(localStorage)),
  );
  expect(JSON.parse(all["chikari-author-v1"]).books).toHaveLength(0);
  for (const owner of ["demo-reader", "other-reader"]) {
    const member = JSON.parse(all["chikari-member:" + owner]);
    expect(member.votes).toEqual({ "/chat:1": 1 });
    expect(member.bookmarks).toEqual({ unrelated: { status: "Planning" } });
    expect(member.saved).toEqual([]);
    expect(member.notifications).toEqual([]);
    expect(member.lists[0].keys).toEqual(["unrelated"]);
  }
});

test("failed multi-record deletion rolls back related writes and retains the selection", async ({
  page,
}) => {
  await seed(page);
  await login(page);
  await page.evaluate((id) => {
    localStorage.setItem(
      "chikari-bookmarks",
      JSON.stringify(["novel:" + id, "unrelated"]),
    );
    const old = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "chikari-author-v1")
        throw new DOMException("Storage quota exceeded", "QuotaExceededError");
      return old.call(this, k, v);
    };
  }, id);
  await page
    .getByRole("checkbox", { name: "Select Harbor manuscript", exact: true })
    .check();
  await page
    .getByRole("button", { name: "Delete selected novels (1)", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete selected novels (1)", exact: true })
    .click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "selection is preserved",
  );
  expect((await saved(page)).books).toHaveLength(1);
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem("chikari-bookmarks")!),
    ),
  ).toEqual(["novel:" + id, "unrelated"]);
});

test("local review locks still block editing and flagged chapters remain pending", async ({
  page,
}) => {
  await seed(page, [manuscript({ locked: true })]);
  await login(page, `/author/works/${id}/write`);
  await expect(
    page.getByRole("heading", { name: "Novel locked for review", exact: true }),
  ).toBeVisible();
  await page.goto("/author/preview");
  await page
    .getByRole("button", { name: "Simulate administrator unlock", exact: true })
    .click();
  await page.goto(`/author/works/${id}/write`);
  await page
    .getByLabel("Chapter title", { exact: true })
    .fill("A reviewed chapter");
  await page
    .getByLabel("Chapter content", { exact: true })
    .fill(body + " [review]");
  await page.getByRole("checkbox", { name: /I have read/ }).check();
  await page
    .getByRole("button", { name: "Publish chapter", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Pending review");
  expect(
    (await saved(page)).books[0].chapters.find(
      (c: { number: number }) => c.number === 2,
    ).state,
  ).toBe("pending");
});

test("library displays real local rating averages rather than the zero catalog placeholder", async ({
  page,
}) => {
  await seed(page);
  await login(page);
  await page.evaluate((id) => {
    for (const [owner, rating] of [
      ["reader-a", 8],
      ["reader-b", 6],
    ] as const)
      localStorage.setItem(
        "chikari-member:" + owner,
        JSON.stringify({ bookmarks: { ["novel:" + id]: { rating } } }),
      );
    window.dispatchEvent(new Event("chikari-members"));
  }, id);
  await expect(page.locator(".studio-row-rating")).toHaveText("7.0");
});

test("warning suppression remembers only the chosen status", async ({
  page,
}) => {
  await seed(page);
  await login(page, `/author/works/${id}`);
  await page
    .getByRole("button", { name: "Change status", exact: true })
    .click();
  await page.getByRole("radio", { name: /Hiatus/ }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await page
    .getByRole("checkbox", {
      name: "Don’t show this warning again",
      exact: true,
    })
    .check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Change status", exact: true })
    .click();
  await page.getByRole("radio", { name: /Ongoing/ }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Change status", exact: true })
    .click();
  await page.getByRole("radio", { name: /Hiatus/ }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await saved(page)).books[0].status).toBe("hiatus");
  await page
    .getByRole("button", { name: "Change status", exact: true })
    .click();
  await page.getByRole("radio", { name: /Completed/ }).check();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toContainText(
    "still edit published chapters",
  );
});
