import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const esbuild = require("../../backend/node_modules/esbuild");
const { chromium } = require("../node_modules/@playwright/test");

test("Production AuthorProvider regression: pagination page 2 stability, pre-effect account switch isolation, role capability precedence, and unmount abort", async () => {
  const virtualEntry = `
    import React, { useEffect, useState } from "react";
    import { createRoot } from "react-dom/client";
    import { AuthorProvider, useAuthor } from "./components/author/author-store";
    import { useLocalAccount } from "@/lib/local-account";

    window.__renderLog = [];

    function Consumer({ onReady }) {
      const author = useAuthor();
      const { user } = useLocalAccount();
      window.__renderLog.push({
        userId: user?.id || null,
        mineIds: author.mine.map((m) => m.id),
        ready: author.ready,
        enabled: author.enabled,
        page: author.pagination.page,
        error: author.error,
        taxCount: author.taxonomies.length,
        taxError: author.taxonomiesError,
      });
      useEffect(() => {
        window.__author = author;
      }, [author]);
      return null;
    }

    function Harness() {
      const [visible, setVisible] = useState(true);
      useEffect(() => {
        window.__setMounted = setVisible;
      }, []);
      if (!visible) return null;
      return React.createElement(AuthorProvider, null, React.createElement(Consumer));
    }

    const root = createRoot(document.getElementById("root"));
    root.render(React.createElement(Harness));
  `;

  // Disclosed test stub replacing ONLY external session/nav boundaries so real AuthorProvider logic runs in Chromium
  const accountStubPlugin = {
    name: "test-session-boundary",
    setup(build: any) {
      build.onResolve({ filter: /^@\/lib\/local-account$/ }, () => ({
        path: "local-account-stub",
        namespace: "stub",
      }));
      build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({
        resolveDir: path.resolve(__dirname, ".."),
        contents: `
          import { useSyncExternalStore } from "react";
          let state = { user: null, ready: false };
          const listeners = new Set();
          window.__setSession = (next) => {
            state = next;
            listeners.forEach((l) => l());
          };
          export const accountId = (u) => (u?.id || "");
          export function useLocalAccount() {
            return {
              ...useSyncExternalStore(
                (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
                () => state,
                () => state
              ),
              signOut: () => {},
            };
          }
        `,
        loader: "js",
      }));
      build.onResolve({ filter: /^next\/navigation$/ }, () => ({
        path: "next-nav-stub",
        namespace: "nav-stub",
      }));
      build.onLoad({ filter: /.*/, namespace: "nav-stub" }, () => ({
        contents: `export const usePathname = () => "/author";`,
        loader: "js",
      }));
    },
  };

  const built = await esbuild.build({
    stdin: {
      contents: virtualEntry,
      resolveDir: path.resolve(__dirname, ".."),
      loader: "jsx",
    },
    bundle: true,
    write: false,
    format: "iife",
    tsconfig: path.resolve(__dirname, "../tsconfig.json"),
    plugins: [accountStubPlugin],
    define: { "process.env.NODE_ENV": '"test"' },
  });

  const bundleCode = built.outputFiles[0].text;
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE;
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : { channel: "chrome" }),
    headless: true,
  });

  try {
    const context = await browser.newContext();
    const page = await context.newPage();

    await page.setContent("<!doctype html><html><body><div id='root'></div></body></html>");
    await page.addScriptTag({
      content: `
        window.__requests = [];
        window.__signals = [];
        window.__pendingControllers = [];
        window.__deferWorksFetch = false;
        window.__failWorksFetch = false;
        window.fetch = async (input, init) => {
          const url = String(input);
          const signal = init?.signal || null;
          window.__requests.push({ url });
          window.__signals.push(signal);

          if (url.startsWith("/api/v1/taxonomies")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: [{ id: "g1", kind: "genre", slug: "fantasy", name: "Fantasy", minimumContentRating: "safe" }],
                meta: { requestId: "r1", hasNext: false },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }

          if (url.includes("page=2")) {
            return new Response(
              JSON.stringify({
                success: true,
                data: [{ id: "work-p2", slug: "w2", title: "Work Page 2", synopsis: "x".repeat(30), medium: "novel", type: "novel", releaseYear: 2026, owner: null, authors: [], coverUrl: null, coverId: "c1", genres: [], tags: [], warnings: [], status: "draft", publishedChapterCount: 0, rating: null, bookmarkCount: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), visibility: "private", locked: false, creationComplete: true, version: 1, contentRating: "safe", firstPublishedAt: null, declaredContentRating: "safe", canEditWork: true }],
                meta: { requestId: "r2", total: 105, hasNext: false },
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }

          if (window.__deferWorksFetch) {
            return await new Promise((resolve, reject) => {
              if (signal) {
                signal.addEventListener("abort", () =>
                  reject(new DOMException("Aborted", "AbortError")),
                );
              }
            });
          }

          if (window.__failWorksFetch) {
            return new Response(
              JSON.stringify({ success: false, error: { code: "ERR_500", message: "Backend failed" } }),
              { status: 500, headers: { "Content-Type": "application/json" } },
            );
          }

          return new Response(
            JSON.stringify({
              success: true,
              data: [{ id: "work-p1", slug: "w1", title: "Work Page 1", synopsis: "x".repeat(30), medium: "novel", type: "novel", releaseYear: 2026, owner: null, authors: [], coverUrl: null, coverId: "c1", genres: [], tags: [], warnings: [], status: "draft", publishedChapterCount: 0, rating: null, bookmarkCount: 0, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), visibility: "private", locked: false, creationComplete: true, version: 1, contentRating: "safe", firstPublishedAt: null, declaredContentRating: "safe", canEditWork: true }],
              meta: { requestId: "r1", total: 105, hasNext: true },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        };
      `,
    });
    await page.addScriptTag({ content: bundleCode });

    // 1. Before session ready: NO /me/works call allowed!
    await page.waitForTimeout(50);
    const reqsBeforeReady = await page.evaluate(() =>
      (window as any).__requests.map((r: any) => r.url),
    );
    assert.equal(
      reqsBeforeReady.filter((u: string) => u.includes("/me/works")).length,
      0,
      "Must not fetch /me/works while useLocalAccount ready is false",
    );

    // 2. Activate User A with canAuthor: true
    await page.evaluate(() => {
      (window as any).__setSession({
        ready: true,
        user: { id: "user-a", username: "UserA", email: "a@test.com", canAuthor: true },
      });
    });
    await page.waitForFunction(() => (window as any).__author?.ready === true && (window as any).__author?.mine?.[0]?.id === "work-p1");

    // 3. Navigate pagination to Page 2 -> MUST stay on page 2 and NEVER snap back to page 1!
    const countBeforePage2 = await page.evaluate(() =>
      (window as any).__requests.filter((r: any) => r.url.includes("/me/works")).length,
    );
    await page.evaluate(() => (window as any).__author.pagination.setPage(2));
    await page.waitForFunction(() => (window as any).__author?.pagination?.page === 2 && (window as any).__author?.mine?.[0]?.id === "work-p2");
    await page.waitForTimeout(100);

    const worksUrlsAfterPage2 = await page.evaluate(() =>
      (window as any).__requests
        .filter((r: any) => r.url.includes("/me/works"))
        .map((r: any) => r.url),
    );
    assert.equal(
      worksUrlsAfterPage2.length,
      countBeforePage2 + 1,
      `Expected exactly one /me/works fetch for page 2 without page 1 snap-back, got: ${JSON.stringify(worksUrlsAfterPage2)}`,
    );
    assert.ok(worksUrlsAfterPage2.at(-1).includes("page=2"));
    const finalPageState = await page.evaluate(() => (window as any).__author.pagination.page);
    assert.equal(finalPageState, 2);

    // 4. Slow User A refresh, then switch to User B (admin role, canAuthor: false) and fail User B fetch:
    await page.evaluate(() => {
      (window as any).__deferWorksFetch = true;
      (window as any).__renderLog = [];
      void (window as any).__author.refresh();
    });
    await page.waitForTimeout(30);

    await page.evaluate(() => {
      (window as any).__deferWorksFetch = false;
      (window as any).__failWorksFetch = true;
      (window as any).__renderLog = [];
      (window as any).__setSession({
        ready: true,
        user: { id: "user-b", username: "UserB", email: "b@test.com", role: "admin", canAuthor: false },
      });
    });
    await page.waitForFunction(() => (window as any).__author?.error === "Backend failed");

    // Check EVERY render frame once user-b is active (including pre-effect render #1): must have zero User A works!
    const renderLogsAfterSwitch = await page.evaluate(() => (window as any).__renderLog);
    assert.ok(renderLogsAfterSwitch.length >= 1, "Expected render logs for user-b");
    const leaked = renderLogsAfterSwitch.some(
      (entry: any) =>
        entry.userId === "user-b" &&
        (entry.mineIds.includes("work-p1") ||
          entry.mineIds.includes("work-p2") ||
          entry.mineIds.includes("stale-user-a-work")),
    );
    assert.equal(leaked, false, `User A works leaked for user-b: ${JSON.stringify(renderLogsAfterSwitch)}`);

    // Verify User B (role admin, canAuthor false) has enabled === false and mine === []
    const userBState = await page.evaluate(() => ({
      enabled: (window as any).__author.enabled,
      mine: (window as any).__author.mine,
    }));
    assert.equal(userBState.enabled, false, "admin role must NOT bypass server canAuthor: false");
    assert.deepEqual(userBState.mine, [], "failed User B fetch must clear works, never retain User A works");

    // Verify stale in-flight User A signal was aborted
    const abortedCount = await page.evaluate(() =>
      (window as any).__signals.filter((s: AbortSignal | null) => s?.aborted).length,
    );
    assert.ok(abortedCount >= 1, "Account switch must abort prior in-flight request");

    // 5. Unmount AuthorProvider with in-flight request -> signal must abort!
    await page.evaluate(() => {
      (window as any).__deferWorksFetch = true;
      (window as any).__failWorksFetch = false;
      void (window as any).__author.refresh();
    });
    await page.waitForTimeout(20);
    await page.evaluate(() => (window as any).__setMounted(false));
    await page.waitForTimeout(30);
    const unmountSignalAborted = await page.evaluate(() => {
      const sigs = (window as any).__signals;
      return Boolean(sigs[sigs.length - 1]?.aborted);
    });
    assert.equal(unmountSignalAborted, true, "Unmount must abort in-flight request");
  } finally {
    await browser.close();
  }
});
