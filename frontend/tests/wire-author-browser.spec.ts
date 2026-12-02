import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import path from "node:path";

/**
 * Wire Author - Real Browser Retained Flows
 *
 * SCOPE & COVERAGE:
 * - Real browser interactions executed via ROOT-compatible Webpack Next.js harness
 *   talking to real backend test-server and PostgreSQL.
 * - Zero route mocks (page.route is never used); all network calls hit actual backend APIs.
 * - Validates:
 *   1. Signup & authentication lifecycle for author user.
 *   2. Author terms policy fetch and enabling via modal dialog (POST /me/author-access).
 *   3. Owned works listing (/author) using test-owned readycover fixture.
 *   4. Chapter creation, draft saving, and immediate publication with database verification.
 *   5. Optimistic concurrency 409 handling on details edit, preserving unsaved form input.
 *
 * EXCLUDED FROM LIVE TEST:
 * - Direct browser cover upload (POST /media/uploads) remains excluded because it relies on
 *   live AWS S3 presigned URLs or an upload receiver.
 * - Instead, test-owned fixture readycover is seeded directly into PostgreSQL with strict
 *   owner UUID access control and clean-up guards.
 */

function runAuthorDbHelper(args: string[]): any {
  const testDbUrl = process.env.TEST_DATABASE_URL;
  if (!testDbUrl) {
    throw new Error("TEST_DATABASE_URL environment variable is required");
  }
  const helperPath = path.resolve(
    __dirname,
    "../../backend/test/helpers/assert-wire-author-state.ts",
  );
  const backendDir = path.resolve(__dirname, "../../backend");
  const stdout = execFileSync(
    process.execPath,
    ["--import", "tsx", helperPath, ...args],
    {
      cwd: backendDir,
      encoding: "utf-8",
      env: { ...process.env, TEST_DATABASE_URL: testDbUrl },
    },
  );
  return JSON.parse(stdout);
}

test.describe("Wire Author - Real Browser Retained Flows", () => {
  test.setTimeout(120000);

  test("retained author flow: enable terms, owned listing, chapter draft & publish, details edit 409", async ({
    page,
  }) => {
    const suffix = crypto.randomBytes(4).toString("hex");
    const username = `author_${suffix}`;
    const email = `${username}@example.test`;
    const ownedUserIds: string[] = [];

    // Safe error, failure, and auth navigation diagnostics
    page.on("requestfailed", (req) => {
      try {
        const parsed = new URL(req.url());
        console.log(
          `[REQUEST_FAILED] ${req.method()} path=${parsed.pathname} failure=${req.failure()?.errorText}`,
        );
      } catch {
        console.log(`[REQUEST_FAILED] failure=${req.failure()?.errorText}`);
      }
    });

    page.on("response", (res) => {
      try {
        const url = new URL(res.url());
        if (
          url.pathname.includes("/manuscript") ||
          url.pathname.includes("/auth/refresh") ||
          url.pathname.endsWith("/me")
        ) {
          console.log(
            `[AUTH_NAV_DIAG] ${res.request().method()} ${url.pathname} status=${res.status()}`,
          );
        }
      } catch {}
    });

    page.on("pageerror", (err) => {
      console.log(`[PAGE_ERROR] ${err.name}: ${err.message}`);
    });

    let testError: unknown = null;

    try {
      // Ensure author terms policy document is seeded in PostgreSQL
      runAuthorDbHelper(["--seed-author-terms"]);

      // -------------------------------------------------------------
      // 1. Sign up a new user
      // -------------------------------------------------------------
      await page.goto("/signup");
      await page.fill('input[name="username"]', username);
      await page.fill('input[name="email"]', email);
      await page.fill('input[name="password"]', "AuthorPass123");
      await page.fill('input[name="confirmPassword"]', "AuthorPass123");

      const registerPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/register") && r.status() === 201,
        { timeout: 20000 },
      );
      await page.click('button[type="submit"]');
      const regRes = await registerPromise;
      const regBody = await regRes.json().catch(() => null);
      const userId = regBody?.data?.id;
      expect(userId).toBeDefined();
      ownedUserIds.push(userId);

      await expect(page.locator(".form-feedback")).toContainText(
        "Account created successfully",
      );

      // -------------------------------------------------------------
      // 2. Log in
      // -------------------------------------------------------------
      await page.goto("/login");
      await page.fill('input[name="email"]', username);
      await page.fill('input[name="password"]', "AuthorPass123");

      const loginPromise = page.waitForResponse(
        (r) => r.url().includes("/auth/login") && r.status() === 200,
        { timeout: 20000 },
      );
      await page.click('button[type="submit"]');
      await loginPromise;
      await expect(page.locator("button.account-trigger")).toBeVisible();

      // -------------------------------------------------------------
      // 3. Navigate to Author Studio and Enable Author Access
      // -------------------------------------------------------------
      await page.goto("/author");
      const enableBtn = page.getByRole("button", { name: /Enable My novels/i });
      await expect(enableBtn).toBeVisible();

      const enableAccessPromise = page.waitForResponse(
        (r) => r.url().includes("/me/author-access") && r.status() === 200,
        { timeout: 15000 },
      );
      await enableBtn.click();
      await enableAccessPromise;

      // Assert welcome section is replaced with author studio workspace
      await expect(enableBtn).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Create novel", exact: true }),
      ).toBeVisible();

      // -------------------------------------------------------------
      // 4. Seed test-owned readycover fixture and novel in PostgreSQL
      // -------------------------------------------------------------
      const coverSeed = runAuthorDbHelper(["--seed-ready-cover", userId]);
      expect(coverSeed.success).toBe(true);
      const coverId = coverSeed.coverId;

      const novelTitle = `Aethelgard Legends ${suffix}`;
      const novelSeed = runAuthorDbHelper([
        "--seed-novel",
        userId,
        coverId,
        novelTitle,
      ]);
      expect(novelSeed.success).toBe(true);
      const workId = novelSeed.workId;

      // Refresh /author to load owned works listing from real backend
      await page.goto("/author");
      const novelListingLink = page.locator(
        `a.studio-title-link[href="/author/works/${workId}"]`,
      );
      await expect(novelListingLink).toBeVisible();
      await expect(
        page.getByRole("link", { name: novelTitle, exact: true }),
      ).toBeVisible();

      // -------------------------------------------------------------
      // 5. Navigate to Chapter Editor, draft chapter, and publish
      // -------------------------------------------------------------
      await page.goto(`/author/works/${workId}/write`);

      // Fill chapter draft details
      await page.getByLabel(/Chapter title/i).fill("Chapter 1: The Broken Seal");

      // Body text >= 300 characters to fulfill publication requirement
      const chapterBodyText =
        "The ancient obsidian gate had stood silent at the edge of Eldoria for three centuries. " +
        "When the azure runes flickered and cracked with lightning, the surrounding earth began to tremble. " +
        "Kira held her staff firm, feeling the raw resonance humming through the cold mountain air. " +
        "No mortal had unsealed this passage since the age of heroes, yet here it opened before her eyes.";
      expect(chapterBodyText.length).toBeGreaterThanOrEqual(300);

      await page.getByLabel(/Chapter content/i).fill(chapterBodyText);

      // Save draft privately
      const draftSavePromise = page.waitForResponse(
        (r) => {
          try {
            const url = new URL(r.url());
            return (
              r.request().method() === "POST" &&
              url.pathname.endsWith(`/works/${workId}/chapters`)
            );
          } catch {
            return false;
          }
        },
        { timeout: 15000 },
      );
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const draftSaveRes = await draftSavePromise;
      const draftSaveBody = await draftSaveRes.json().catch(() => null);
      expect(
        draftSaveRes.status(),
        `Save draft failed with status ${draftSaveRes.status()}: ${JSON.stringify(draftSaveBody)}`,
      ).toBe(201);

      // Verify notice in UI
      await expect(page.locator("body")).toContainText(
        "Saved privately. This chapter has not been published.",
      );

      // Verify chapter in PostgreSQL via DB helper
      const pgChapterState1 = runAuthorDbHelper(["--assert-chapter", workId]);
      expect(pgChapterState1.chapters.length).toBe(1);
      const ch1 = pgChapterState1.chapters[0];
      expect(ch1.number).toBe("1");
      expect(ch1.draft_title).toBe("Chapter 1: The Broken Seal");
      expect(ch1.published_revision_id).toBeNull();
      expect(ch1.published_at).toBeNull();

      // Check publish rights agreement checkbox before publishing
      const publishRightsCheckbox = page.getByRole("checkbox", {
        name: /right to publish this chapter/i,
      });
      await publishRightsCheckbox.check();
      await expect(publishRightsCheckbox).toBeChecked();

      // Publish chapter immediately
      const publishPromise = page.waitForResponse(
        (r) => {
          try {
            const url = new URL(r.url());
            return (
              r.request().method() === "POST" &&
              url.pathname.includes(`/works/${workId}/chapters/`) &&
              url.pathname.endsWith("/publications")
            );
          } catch {
            return false;
          }
        },
        { timeout: 15000 },
      );
      const publishBtn = page.getByRole("button", {
        name: "Publish chapter",
        exact: true,
      });
      await expect(publishBtn).toBeEnabled();
      await publishBtn.click();
      const publishRes = await publishPromise;
      const publishBody = await publishRes.json().catch(() => null);
      expect(
        publishRes.status(),
        `Publish failed with status ${publishRes.status()}: ${JSON.stringify(publishBody)}`,
      ).toBe(201);
      expect(publishBody?.data?.state).toBe("published");
      expect(publishBody?.data?.publishedRevisionId).toBeTruthy();

      // Verify immediate publication notice
      await expect(page.locator("body")).toContainText(
        "Chapter published successfully.",
      );

      // Verify publication in PostgreSQL
      const pgChapterState2 = runAuthorDbHelper(["--assert-chapter", workId]);
      expect(pgChapterState2.chapters.length).toBe(1);
      const ch2 = pgChapterState2.chapters[0];
      expect(ch2.published_revision_id).not.toBeNull();
      expect(ch2.published_at).not.toBeNull();

      const readerPage = await page.context().newPage();
      try {
        const publishedWork = await page.request.get(`/api/v1/works/${workId}`);
        expect(publishedWork.status()).toBe(200);
        const { data: publicWork } = await publishedWork.json();
        await readerPage.goto("/");
        await readerPage.locator(`a[href="/novels/${publicWork.slug}"]`).first().click();
        await expect(readerPage.getByRole("heading", { name: publicWork.title, exact: true }).first()).toBeVisible();
        await readerPage.getByRole("button", { name: "Bookmark", exact: true }).click();
        await readerPage.getByRole("button", { name: "Planning", exact: true }).click();
        await expect(readerPage.getByRole("button", { name: "Bookmark", exact: true })).toHaveText("Planning");
        await readerPage.getByRole("button", { name: "Rate this story" }).click();
        await readerPage.getByRole("spinbutton", { name: "Rating", exact: true }).fill("7");
        await readerPage.getByRole("button", { name: "Save rating" }).click();
        await expect(readerPage.getByRole("button", { name: "Rate this story" })).toHaveText("7");
        const discussion = readerPage.getByRole("region", { name: "Story discussion" });
        await discussion.getByLabel("Write a comment").fill("Comment persisted through PostgreSQL");
        await discussion.getByRole("button", { name: "Post comment" }).click();
        await expect(discussion.getByText("Comment persisted through PostgreSQL")).toBeVisible();
        await discussion.getByRole("button", { name: "Reply", exact: true }).click();
        await discussion.getByLabel("Write a reply").fill("A reply to the persisted comment");
        await discussion.getByRole("button", { name: "Post reply" }).click();
        await expect(discussion.getByText("A reply to the persisted comment")).toBeVisible();
        await discussion.getByRole("button", { name: "Reviews", exact: true }).click();
        await discussion.getByRole("button", { name: "Write a review", exact: true }).click();
        await discussion.getByLabel("Rating out of 10").fill("8");
        await discussion.getByLabel("Write a review").fill("Review persisted through PostgreSQL");
        await discussion.getByRole("button", { name: "Post review" }).click();
        await expect(discussion.getByText("Review persisted through PostgreSQL")).toBeVisible();
        const readingProgress = readerPage.waitForResponse((response) =>
          response.request().method() === "PUT" &&
          new URL(response.url()).pathname === `/api/v1/me/history/${workId}`,
        );
        await readerPage.locator(`a[href="/novels/${publicWork.slug}/1"]`).first().click();
        await expect(readerPage.getByText(chapterBodyText, { exact: true }).first()).toBeVisible();
        expect((await readingProgress).status()).toBe(200);
        await readerPage.goto("/continue-reading");
        const history = readerPage.getByRole("main", { name: "Reading history" });
        const historyLink = history.getByRole("link", { name: publicWork.title, exact: true });
        await expect(historyLink).toBeVisible();
        await history.getByRole("button", { name: /^Remove .+ from history$/ }).click();
        await expect(historyLink).toHaveCount(0);
        await history.getByRole("button", { name: "Undo removal" }).click();
        await expect(historyLink).toBeVisible();
        await readerPage.goto("/profile/bookmarks");
        await expect(readerPage.getByRole("link", { name: publicWork.title, exact: true })).toBeVisible();
        await expect(readerPage.getByText("· 7/10")).toBeVisible();

        await readerPage.goto(`/search?q=${encodeURIComponent(publicWork.title)}`);
        await expect(readerPage.locator(`a[href="/novels/${publicWork.slug}"]`).first()).toBeVisible();
        await readerPage.getByRole("button", { name: "Find a story" }).click();
        await expect(readerPage.getByRole("dialog", { name: "Story advisor" })
          .getByText(/^[1-9]\d* novels$/)).toBeVisible();

        const rankingsResponse = readerPage.waitForResponse((response) =>
          new URL(response.url()).pathname === "/api/v1/rankings/works",
        );
        await readerPage.goto("/leaderboard?board=featured");
        expect((await rankingsResponse).status()).toBe(200);
      } finally {
        await readerPage.close();
      }

      // -------------------------------------------------------------
      // 6. Optimistic Concurrency 409 on Novel Details Edit
      // -------------------------------------------------------------
      // Navigate back to novel management via client-side link to preserve SPA auth session
      const backLink = page.getByRole("link", {
        name: "Back to novel",
        exact: true,
      });
      await expect(backLink).toBeVisible();

      const manuscriptPromise = page.waitForResponse(
        (r) => {
          try {
            const url = new URL(r.url());
            return (
              r.request().method() === "GET" &&
              url.pathname.endsWith(`/works/${workId}/manuscript`) &&
              r.status() === 200
            );
          } catch {
            return false;
          }
        },
        { timeout: 15000 },
      );
      await backLink.click();
      const manuscriptRes = await manuscriptPromise;
      const manuscriptBody = await manuscriptRes.json().catch(() => null);
      const loadedWorkVersion: number = manuscriptBody?.data?.version;
      expect(typeof loadedWorkVersion).toBe("number");
      expect(loadedWorkVersion).toBeGreaterThan(0);

      // Verify URL has navigated and Details tab is visible
      await expect(page).toHaveURL(`/author/works/${workId}`);
      const detailsTab = page.getByRole("button", {
        name: "Details",
        exact: true,
      });
      await expect(detailsTab).toBeVisible();
      await detailsTab.click();

      // Verify Details form displays current novel title
      const titleInput = page.getByLabel("Novel title");
      await expect(titleInput).toBeVisible();
      await expect(titleInput).toHaveValue(novelTitle);

      // Verify PostgreSQL work version matches the version loaded into UI
      const pgWorkBefore = runAuthorDbHelper(["--get-work", workId]);
      expect(pgWorkBefore.success).toBe(true);
      expect(pgWorkBefore.work.version).toBe(loadedWorkVersion);

      // Edit title in form
      const updatedTitle = `Aethelgard Legends: The Shattered Realm ${suffix}`;
      await titleInput.fill(updatedTitle);
      await expect(titleInput).toHaveValue(updatedTitle);

      // Concurrently bump version in database to simulate conflict (scoped to test-created work and owner UUID)
      const bumpRes = runAuthorDbHelper(["--bump-work-version", workId, userId]);
      expect(bumpRes.success).toBe(true);
      expect(bumpRes.updated.version).toBe(loadedWorkVersion + 1);
      expect(bumpRes.updated.owner_id).toBe(userId);

      // Submit form with stale expectedVersion (loadedWorkVersion)
      const patchDetailsPromise = page.waitForResponse(
        (r) => {
          try {
            const url = new URL(r.url());
            return (
              r.request().method() === "PATCH" &&
              url.pathname.endsWith(`/works/${workId}`)
            );
          } catch {
            return false;
          }
        },
        { timeout: 15000 },
      );
      await page.click('form.studio-novel-details button.button.primary:has-text("Save")');
      const patchRes = await patchDetailsPromise;
      const patchReqBody = JSON.parse(patchRes.request().postData() || "{}");
      expect(patchReqBody.expectedVersion).toBe(loadedWorkVersion);

      const patchBody = await patchRes.json().catch(() => null);
      expect(
        patchRes.status(),
        `Expected PATCH status 409, got ${patchRes.status()}: ${JSON.stringify(patchBody)}`,
      ).toBe(409);
      expect(patchBody?.error?.code).toBe("VERSION_409");

      // Verify UI displays conflict error notice (using .first() to prevent strict-mode ambiguity)
      const errorAlert = page.locator('[role="alert"].studio-error').first();
      await expect(errorAlert).toBeVisible();
      await expect(errorAlert).toContainText(
        "This story has changed. Reload before saving again.",
      );

      // CRITICAL: Verify that the unsaved edit was NOT lost from the form
      await expect(titleInput).toHaveValue(updatedTitle);

      // -------------------------------------------------------------
      // 7. Verify Auth Persistence on Hard Reload
      // -------------------------------------------------------------
      // Reload page to simulate session re-validation
      await page.reload();
      await expect(page).toHaveURL(`/author/works/${workId}`);

      const detailsTabReload = page.getByRole("button", {
        name: "Details",
        exact: true,
      });
      await expect(detailsTabReload).toBeVisible();


    } catch (err) {
      testError = err;
      throw err;
    } finally {
      // -------------------------------------------------------------
      // 7. Test Fixture Cleanup
      // -------------------------------------------------------------
      if (ownedUserIds.length > 0) {
        try {
          runAuthorDbHelper(["--cleanup", ...ownedUserIds]);
        } catch (cleanupErr) {
          console.error("[CLEANUP_FAILED]", cleanupErr);
          if (testError) {
            console.error("[ORIGINAL_TEST_ERROR]", testError);
            throw new Error(
              `Test failed with: ${testError instanceof Error ? testError.message : String(testError)}\nAND cleanup also failed with: ${cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr)}`,
            );
          }
          throw cleanupErr;
        }
      }
    }
  });
});
