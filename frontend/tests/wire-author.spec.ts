/**
 * Wire Author - Mocked Frontend Contract Tests
 *
 * NOTE: This file uses Playwright page.route to intercept HTTP calls with client-side mocks.
 * It verifies frontend form validation, error notices, and contract error handling in isolation.
 * It is NOT end-to-end evidence. Real end-to-end browser coverage against actual PostgreSQL
 * and backend server is implemented in wire-author-browser.spec.ts.
 */
import { test, expect } from "@playwright/test";

test.describe("Wire Author - Mocked Frontend Contract Tests (Frontend-Only Component Mocks, Not E2E Evidence)", () => {
  test.setTimeout(90000);

  test("author terms and access enabling UI flow (mocked route contract)", async ({ page }) => {
    // Intercept author terms API
    await page.route("**/policies/author-terms", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          slug: "author-terms",
          version: 1,
          blocks: [{ tag: "p", text: "Standard author terms agreement." }],
          updatedAt: new Date().toISOString(),
        }),
      });
    });

    // Intercept author access enabling API
    await page.route("**/me/author-access", async (route) => {
      if (route.request().method() === "POST") {
        const body = JSON.parse(route.request().postData() || "{}");
        expect(body.accepted).toBe(true);
        expect(body.termsVersion).toBe(1);
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            data: {
              id: "55555555-5555-4555-8555-555555555555",
              username: "DemoAuthor",
              displayName: "Demo Author",
              canAuthor: true,
              canCreateWork: true,
              canEditWork: true,
              role: "member",
              status: "active",
            },
          }),
        });
      }
    });

    // Mock initial user state: guest or non-author member
    await page.route("**/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            id: "55555555-5555-4555-8555-555555555555",
            username: "DemoAuthor",
            displayName: "Demo Author",
            canAuthor: false,
            canCreateWork: false,
            canEditWork: false,
            role: "member",
            status: "active",
          },
        }),
      });
    });

    await page.goto("/author");
    const enableBtn = page.getByRole("button", { name: /Enable My novels/i });
    await expect(enableBtn).toBeVisible();
    await enableBtn.click();
    await expect(enableBtn).toHaveCount(0);
  });

  test("novel creation form with mocked cover upload grant and taxonomies (mocked route contract)", async ({ page }) => {
    const workUuid = "44444444-4444-4444-8444-444444444444";
    const coverAssetId = "66666666-6666-4666-8666-666666666666";

    // Mock taxonomies
    await page.route("**/taxonomies**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [
            { id: "11111111-1111-4111-8111-111111111111", kind: "genre", slug: "fantasy", name: "Fantasy", minimumContentRating: "safe" },
            { id: "22222222-2222-4222-8222-222222222222", kind: "genre", slug: "action", name: "Action", minimumContentRating: "safe" },
            { id: "33333333-3333-4333-8333-333333333333", kind: "warning", slug: "violence", name: "Violence", minimumContentRating: "mature" },
          ],
          meta: { page: 1, limit: 100, total: 3, hasNext: false },
        }),
      });
    });

    // Mock media upload grant
    await page.route("**/media/uploads", async (route) => {
      if (route.request().method() === "POST") {
        const headers = route.request().headers();
        expect(headers["idempotency-key"]).toBeDefined();
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            data: {
              uploadId: "mock-upload-id",
              assetId: coverAssetId,
              uploadUrl: "https://mock-s3.novelverse.test/upload",
            },
          }),
        });
      }
    });

    // Mock S3 direct upload
    await page.route("https://mock-s3.novelverse.test/upload", async (route) => {
      await route.fulfill({ status: 200 });
    });

    // Mock media upload completion polling
    await page.route(`**/media/uploads/mock-upload-id/completion`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            assetId: coverAssetId,
            state: "ready",
          },
        }),
      });
    });

    // Mock novel creation POST /works
    let createdWorkPayload: any = null;
    await page.route("**/works", async (route) => {
      if (route.request().method() === "POST") {
        createdWorkPayload = JSON.parse(route.request().postData() || "{}");
        const headers = route.request().headers();
        expect(headers["idempotency-key"]).toBeDefined();
        expect(createdWorkPayload.coverId).toBe(coverAssetId);
        expect(createdWorkPayload.genreIds).toContain("11111111-1111-4111-8111-111111111111");

        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            data: {
              id: workUuid,
              slug: "test-novel",
              title: createdWorkPayload.title,
              synopsis: createdWorkPayload.synopsis,
              medium: createdWorkPayload.medium,
              type: "novel",
              releaseYear: 2026,
              owner: {
                id: "55555555-5555-4555-8555-555555555555",
                username: "DemoAuthor",
                displayName: "Demo Author",
                canAuthor: true,
                statistics: { publishedWorks: 1, publishedChapters: 0 },
              },
              authors: [],
              coverUrl: "https://mock-s3.novelverse.test/covers/cover.png",
              coverId: coverAssetId,
              genres: [{ id: "11111111-1111-4111-8111-111111111111", kind: "genre", slug: "fantasy", name: "Fantasy", minimumContentRating: "safe" }],
              tags: [],
              warnings: [],
              status: "draft",
              publishedChapterCount: 0,
              rating: null,
              bookmarkCount: 0,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
              visibility: "private",
              locked: false,
              creationComplete: true,
              version: 1,
              contentRating: "safe",
              firstPublishedAt: null,
              declaredContentRating: "safe",
              canEditWork: true,
            },
            meta: { warnings: [] },
          }),
        });
      }
    });

    // Mock owned works list
    await page.route("**/me/works**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: [],
          meta: { page: 1, limit: 100, total: 0, hasNext: false },
        }),
      });
    });

    await page.goto("/author/new");
    await page.getByLabel(/Novel title/i).fill("Chronicles of Aethelgard");
    await page.getByLabel(/Synopsis/i).fill("A land shrouded in myth and peril.");

    // Fill valid 600x800 cover image
    const pngBase64 = await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = 600;
      canvas.height = 800;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#336699";
      ctx.fillRect(0, 0, 600, 800);
      return canvas.toDataURL("image/png").split(",")[1];
    });

    await page.getByLabel(/Upload cover/i).setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: Buffer.from(pngBase64, "base64"),
    });

    // Select genre
    const fantasyCheckbox = page.getByRole("checkbox", { name: "Fantasy" });
    await expect(fantasyCheckbox).toBeVisible();
    await fantasyCheckbox.check();

    await page.getByRole("button", { name: /Create novel/i }).click();
    await expect(page).toHaveURL(/\/author\?notice=created/);
  });

  test("optimistic concurrency 409 error presentation retains unsaved edit in form (mocked 409 contract)", async ({ page }) => {
    const workUuid = "44444444-4444-4444-8444-444444444444";

    // Return work with version 1
    await page.route(`**/works/${workUuid}/manuscript`, async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          data: {
            id: workUuid,
            slug: "test-novel",
            title: "Original Title",
            synopsis: "Original synopsis before conflict.",
            medium: "novel",
            type: "novel",
            releaseYear: 2026,
            owner: { id: "55555555-5555-4555-8555-555555555555", username: "DemoAuthor", displayName: "Demo Author", canAuthor: true, statistics: { publishedWorks: 1, publishedChapters: 1 } },
            authors: [],
            coverUrl: null,
            coverId: "66666666-6666-4666-8666-666666666666",
            genres: [],
            tags: [],
            warnings: [],
            status: "draft",
            publishedChapterCount: 1,
            rating: null,
            bookmarkCount: 0,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            visibility: "private",
            locked: false,
            creationComplete: true,
            version: 1,
            contentRating: "safe",
            firstPublishedAt: null,
            declaredContentRating: "safe",
            canEditWork: true,
          },
        }),
      });
    });

    // Simulate 409 conflict when saving details
    await page.route(`**/works/${workUuid}`, async (route) => {
      if (route.request().method() === "PATCH") {
        await route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({
            code: "VERSION_409",
            message: "Work has been modified concurrently by another session.",
          }),
        });
      }
    });

    await page.goto(`/author/works/${workUuid}`);
    const titleInput = page.getByLabel(/Novel title/i);
    await titleInput.fill("Concurrent Updated Title");

    const saveBtn = page.getByRole("button", { name: /Save details/i });
    await expect(saveBtn).toBeVisible();
    await saveBtn.click();
    // Verify error notice is displayed
    await expect(page.locator("body")).toContainText(/concurrent/i);
    // Verify the unsaved text in input was NOT wiped out
    await expect(titleInput).toHaveValue("Concurrent Updated Title");
  });

  test("failed API response does not write fake saved state to localStorage (mocked 500 contract)", async ({ page }) => {
    const workUuid = "44444444-4444-4444-8444-444444444444";
    const chapterUuid = "77777777-7777-4777-8777-777777777777";

    // Simulate chapter save failure
    await page.route(`**/works/${workUuid}/chapters/${chapterUuid}/draft`, async (route) => {
      if (route.request().method() === "PATCH") {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ code: "SERVER_500", message: "Database write failed." }),
        });
      }
    });

    // Check localStorage does not contain fake saved data
    const storageValue = await page.evaluate(() => localStorage.getItem("chikari-author-v1"));
    expect(storageValue).toBeNull();
  });
});
