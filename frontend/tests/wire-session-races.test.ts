import assert from "node:assert/strict";
import { test, beforeEach, afterEach } from "node:test";
import { SessionClient } from "../shared/auth/session-client";
import * as apiClient from "../shared/api/client";

const ORIGINAL_FETCH = global.fetch;

beforeEach(() => {
    (global as any).fetch = ORIGINAL_FETCH;
    Object.defineProperty(global, "navigator", {
        value: {
            locks: {
                request: async (_name: string, callback: () => Promise<any>) => {
                    return callback();
                }
            }
        },
        writable: true,
        configurable: true
    });
});

afterEach(() => {
    (global as any).fetch = ORIGINAL_FETCH;
    delete (global as any).navigator;
});

afterEach(() => {
    (global as any).fetch = ORIGINAL_FETCH;
});

test("SessionClient race condition: stale reloadUser A during login B ignored", async () => {
  const client = new SessionClient();
  const UUID_A = "user-a-123";
  const UUID_B = "user-b-456";

  // Mock login/me
  (global as any).fetch = async (url: string, init: RequestInit): Promise<Response> => {
    if (url.includes("/auth/login")) {
      const body = JSON.parse(init.body as string);
      const id = body.username === "user-a" ? UUID_A : UUID_B;
      return new Response(JSON.stringify({
        success: true,
        data: { user: { id }, accessToken: "tok", expiresIn: 900, sessionId: "s1" },
        meta: { requestId: "1" }
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
  };

  // Await login A
  await client.login({ username: "user-a", password: "p" } as any);
  assert.equal(client.getSnapshot().user?.id, UUID_A);

  let resolveA: (value: any) => void;
  const slowA = new Promise((resolve) => { resolveA = resolve; });

  (global as any).fetch = async (url: string, init: RequestInit) => {
    if (url.includes("/me")) {
      await slowA;
      return new Response(JSON.stringify({
        success: true,
        data: { id: UUID_A, username: "user-a" },
        meta: { requestId: "1" }
      }), { status: 200 });
    }
    if (url.includes("/auth/login")) {
        return new Response(JSON.stringify({
            success: true,
            data: { user: { id: UUID_B }, accessToken: "tok", expiresIn: 900, sessionId: "s2" },
            meta: { requestId: "1" }
        }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
  };

  // Trigger slow reload A
  const reloadPromise = client.reloadUser();

  // Trigger login B
  await client.login({ username: "user-b", password: "p" } as any);
  assert.equal(client.getSnapshot().user?.id, UUID_B, "Snapshot B persisted");

  // Resolve A
  resolveA!({});

  await reloadPromise;

  const state = client.getSnapshot();
  assert.equal(state.user?.id, UUID_B, "Session should remain user B after stale reload A");
});

test("SessionClient race condition: deferred refresh after logout ignored", async () => {
  const client = new SessionClient();
  let resolveRefresh: (value: any) => void;
  const slowRefresh = new Promise((resolve) => { resolveRefresh = resolve; });

  (global as any).fetch = async (url: string) => {
    if (url.includes("/auth/refresh")) {
      await slowRefresh;
      return new Response(JSON.stringify({
        success: true,
        data: { user: { id: "user-a" }, accessToken: "tok-a", expiresIn: 900, sessionId: "s-a" },
        meta: { requestId: "1" }
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
  };

  const refreshPromise = client.refresh();

  // Logout must be awaited
  await client.logout();
  assert.equal(client.getSnapshot().status, "guest");

  resolveRefresh!({});
  await refreshPromise;

  assert.equal(client.getSnapshot().status, "guest", "Should remain guest after stale refresh");
});

test("SessionClient logout server 503 failure handled", async () => {
  const client = new SessionClient();

  (global as any).fetch = async (url: string) => {
    if (url.includes("/auth/logout")) {
      return new Response(JSON.stringify({ success: false, error: { message: "503" } }), { status: 503 });
    }
    return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
  };

  await assert.rejects(
      client.logout(),
      /Logout confirmed locally, but server failed to revoke session./
  );
  assert.equal(client.getSnapshot().status, "guest", "Local session must be cleared despite server 503");
});

test("SessionClient failed logout -> refresh returns null without fetch", async () => {
  const client = new SessionClient();
  let fetchCount = 0;
  (global as any).fetch = async (url: string) => {
    if (url.includes("/auth/logout")) return new Response(JSON.stringify({}), { status: 503 });
    if (url.includes("/auth/refresh")) {
      fetchCount++;
      return new Response(JSON.stringify({ success: true, data: { user: { id: "a" } } }), { status: 200 });
    }
    return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
  };
  await assert.rejects(client.logout());
  const token = await client.refresh();
  assert.strictEqual(token, null);
  assert.strictEqual(fetchCount, 0, "Refresh should not fetch after failed logout");
});

test("SessionClient deliberate login restores allowed refresh", async () => {
    const client = new SessionClient();
    let fetchCount = 0;
    (global as any).fetch = async (url: string, init: any) => {
        if (url.includes("/auth/login")) return new Response(JSON.stringify({ success: true, data: { user: { id: "a" }, accessToken: "tok", sessionId: "s1" }, meta: { requestId: "1" } }), { status: 200 });
        if (url.includes("/auth/refresh")) {
            fetchCount++;
            return new Response(JSON.stringify({ success: true, data: { user: { id: "a" }, accessToken: "tok", sessionId: "s1" }, meta: { requestId: "1" } }), { status: 200 });
        }
        return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
    };
    await client.logout();
    await client.login({ username: "a", password: "p" } as any);
    await client.refresh();
    assert.strictEqual(fetchCount, 0, "Refresh should short-circuit if valid token exists");

    // Force refresh by passing the "failed" token
    const token = await client.refresh("tok");
    assert.strictEqual(token, "tok");
    assert.strictEqual(fetchCount, 1, "Refresh should fetch if forced");
});

test("SessionClient deferred refresh 503 after loginB leaves B", async () => {
    const client = new SessionClient();
    let resolveRefresh: (value: any) => void;
    const slowRefresh = new Promise((resolve) => { resolveRefresh = resolve; });

    (global as any).fetch = async (url: string, init: any) => {
        if (url.includes("/auth/login")) return new Response(JSON.stringify({ success: true, data: { user: { id: "B" }, accessToken: "tokB", sessionId: "sB" }, meta: { requestId: "1" } }), { status: 200 });
        if (url.includes("/auth/refresh")) {
            await slowRefresh;
            return new Response(JSON.stringify({ success: false, error: { message: "503" } }), { status: 503 });
        }
        return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
    };

    // 1. Start deferred refresh A
    const refreshPromise = client.refresh();

    // 2. Trigger login B
    await client.login({ username: "B", password: "p" } as any);

    // 3. Resolve A
    resolveRefresh!(null);
    await refreshPromise;

    assert.strictEqual(client.getSnapshot().user?.id, "B");
});

test("SessionClient protected request 401 -> refresh 503 propagates 503", async () => {
    const client = new SessionClient();
    let steps: string[] = [];
    (global as any).fetch = async (url: string, init: any) => {
        if (url.endsWith("/api/v1/protected")) {
            steps.push("protected");
            return new Response(JSON.stringify({ error: { message: "unauthorized" } }), { status: 401 });
        }
        if (url.includes("/api/v1/auth/refresh")) {
            steps.push("refresh");
            return new Response(JSON.stringify({ error: { message: "503" } }), { status: 503 });
        }
        return new Response(JSON.stringify({ success: true, data: {}, meta: { requestId: "1" } }), { status: 200 });
    };

    // Trigger refresh via interceptor
    await assert.rejects(
        import("../shared/api/client").then(m => m.apiRequest("/protected")),
        (err: any) => err.status === 503
    );
    assert.deepStrictEqual(steps, ["protected", "refresh"]);
});
