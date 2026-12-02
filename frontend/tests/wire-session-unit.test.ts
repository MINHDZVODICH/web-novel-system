import test from "node:test";
import assert from "node:assert/strict";

// Provide minimal browser globals before importing client modules
const store = new Map<string, string>();
(globalThis as any).window = {
  dispatchEvent: () => true,
};
(globalThis as any).localStorage = {
  get length() {
    return store.size;
  },
  key(index: number) {
    return Array.from(store.keys())[index] ?? null;
  },
  getItem(key: string) {
    return store.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    store.set(key, String(value));
  },
  removeItem(key: string) {
    store.delete(key);
  },
  clear() {
    store.clear();
  },
};

import { apiRequest, ApiError } from "../shared/api/client";
import { SessionClient } from "../shared/auth/session-client";
import { accountId, readAccount, validatePassword } from "../lib/local-account";
import { readAdminFeedback, saveAdminFeedbackReview } from "../lib/admin-feedback";

test("validatePassword matches backend ASCII non-whitespace rules", () => {
  assert.equal(validatePassword("ValidPass1"), null);
  assert.match(validatePassword("Short1") || "", /at least 8/);
  assert.match(validatePassword("NoDigitsHere") || "", /digit/);
  assert.match(validatePassword("12345678") || "", /letter/);
  assert.match(validatePassword("Has Space1") || "", /spaces/i);
  assert.match(validatePassword("Abcd123é") || "", /ASCII/);
});

test("accountId returns canonical UUID only and never falls back to username", () => {
  const uuid = "11111111-1111-4111-8111-111111111111";
  assert.equal(
    accountId({ id: uuid, username: "alice", email: "alice@example.com" }),
    uuid,
  );
  assert.equal(
    accountId({ id: "", username: "alice", email: "alice@example.com" }),
    "",
  );
  assert.equal(accountId(null), "");
});

test("readAccount ignores fast cache unless session status is loading", () => {
  store.clear();
  store.set(
    "chikari-session-user-v1",
    JSON.stringify({
      id: "22222222-2222-4222-8222-222222222222",
      username: "cached",
      email: "cached@example.com",
      role: "member",
    }),
  );
  // Default singleton sessionClient starts in "loading"
  assert.equal(readAccount()?.username, "cached");
});

test("apiRequest performs singleflight refresh on genuine 401 and does not swallow 403/503", async () => {
  const client = new SessionClient();
  const originalFetch = globalThis.fetch;
  let refreshCalls = 0;
  let meCalls = 0;

  try {
    (globalThis as any).fetch = async (url: string, init: RequestInit = {}) => {
      if (url === "/api/v1/auth/login") {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: "expired-token",
              tokenType: "Bearer",
              expiresIn: 900,
              sessionId: "sess-1",
              user: {
                id: "33333333-3333-4333-8333-333333333333",
                username: "alice",
                displayName: "Alice",
                penName: null,
                bio: "",
                avatarUrl: null,
                bannerUrl: null,
                canAuthor: false,
                statistics: {},
                email: "alice@example.com",
                role: "member",
                status: "active",
                version: 1,
                canCreateWork: false,
                canEditWork: false,
                authorRestriction: { kind: "none", endsAt: null },
              },
            },
            meta: { requestId: "req-login" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              accessToken: "fresh-token",
              tokenType: "Bearer",
              expiresIn: 900,
              sessionId: "sess-1",
              user: {
                id: "33333333-3333-4333-8333-333333333333",
                username: "alice",
                displayName: "Alice",
                penName: null,
                bio: "",
                avatarUrl: null,
                bannerUrl: null,
                canAuthor: false,
                statistics: {},
                email: "alice@example.com",
                role: "member",
                status: "active",
                version: 1,
                canCreateWork: false,
                canEditWork: false,
                authorRestriction: { kind: "none", endsAt: null },
              },
            },
            meta: { requestId: "req-refresh" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/v1/me") {
        meCalls += 1;
        const auth = new Headers(init.headers).get("Authorization");
        assert.equal(init.credentials, "include");
        if (auth === "Bearer expired-token") {
          return new Response(
            JSON.stringify({
              success: false,
              error: { code: "AUTH_401", message: "Expired" },
              meta: { requestId: "req-401" },
            }),
            { status: 401, headers: { "Content-Type": "application/json" } },
          );
        }
        assert.equal(auth, "Bearer fresh-token");
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: "33333333-3333-4333-8333-333333333333", username: "alice" },
            meta: { requestId: "req-me" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/v1/admin/users") {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: "ADMIN_403", message: "Forbidden" },
            meta: { requestId: "req-403" },
          }),
          { status: 403, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url === "/api/v1/down") {
        return new Response(
          JSON.stringify({
            success: false,
            error: { code: "SERVICE_503", message: "Unavailable" },
            meta: { requestId: "req-503" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    await client.login({ login: "alice", password: "Password123" });
    const [r1, r2] = await Promise.all([
      apiRequest<{ id: string }>("/me"),
      apiRequest<{ id: string }>("/me"),
    ]);
    assert.equal(r1.data.id, "33333333-3333-4333-8333-333333333333");
    assert.equal(r2.data.id, "33333333-3333-4333-8333-333333333333");
    assert.equal(refreshCalls, 1, "Two concurrent 401s must share one refresh call");
    assert.equal(meCalls, 4);

    await assert.rejects(
      () => apiRequest("/admin/users"),
      (err: unknown) => err instanceof ApiError && err.status === 403 && err.code === "ADMIN_403",
    );
    await assert.rejects(
      () => apiRequest("/down"),
      (err: unknown) => err instanceof ApiError && err.status === 503 && err.code === "SERVICE_503",
    );

    store.set("member:33333333-3333-4333-8333-333333333333:draft", "1");
    client.clearLocalSession("logout");
    assert.equal(client.getSnapshot().status, "guest");
    assert.equal(store.get("member:33333333-3333-4333-8333-333333333333:draft"), undefined);
    assert.equal(store.get("chikari-session-user-v1"), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("readAdminFeedback and saveAdminFeedbackReview map real FeedbackReview DTO", async () => {
  const postId = "44444444-4444-4444-8444-444444444444";
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.startsWith("/api/v1/admin/feedback?")) {
      return new Response(
        JSON.stringify({
          success: true,
          data: [
            {
              post: {
                id: postId,
                kind: "post",
                target: { type: "board", id: "55555555-5555-4555-8555-555555555555" },
                author: {
                  id: "66666666-6666-4666-8666-666666666666",
                  username: "FeedbackUser",
                  displayName: "FeedbackUser",
                  penName: null,
                  bio: "",
                  avatarUrl: null,
                  bannerUrl: null,
                  canAuthor: false,
                  statistics: {},
                },
                title: "Reader scroll bug",
                body: "Please keep scroll position on reload.",
                rating: null,
                parentId: null,
                attachmentUrl: null,
                createdAt: "2026-11-17T08:00:00.000Z",
                updatedAt: "2026-11-17T08:00:00.000Z",
                likes: 0,
                dislikes: 0,
                currentVote: 0,
                replyCount: 0,
              },
              status: "new",
              note: "",
              version: 0,
            },
          ],
          meta: { requestId: "req-fb-list" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    if (url === `/api/v1/admin/feedback/${postId}` && init?.method === "PATCH") {
      const parsed = JSON.parse(String(init.body));
      assert.deepEqual(parsed, {
        status: "resolved",
        note: "Fixed in build",
        expectedVersion: 0,
      });
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            post: { id: postId },
            status: "resolved",
            note: "Fixed in build",
            version: 1,
          },
          meta: { requestId: "req-fb-patch" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    throw new Error(`Unexpected fetch ${url}`);
  };

  const originalFetch = globalThis.fetch;
  try {
    (globalThis as any).fetch = fetcher;
    const list = await readAdminFeedback();
    assert.equal(list.length, 1);
    assert.deepEqual(list[0], {
      id: postId,
      title: "Reader scroll bug",
      body: "Please keep scroll position on reload.",
      author: "FeedbackUser",
      source: "Site feedback",
      status: "new",
      note: "",
      version: 0,
      createdAt: "2026-11-17T08:00:00.000Z",
    });

    const updated = await saveAdminFeedbackReview(postId, {
      status: "resolved",
      note: "Fixed in build",
      expectedVersion: 0,
    });
    assert.deepEqual(updated, {
      status: "resolved",
      note: "Fixed in build",
      version: 1,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
