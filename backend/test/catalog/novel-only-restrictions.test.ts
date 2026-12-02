import assert from "node:assert/strict";
import { test } from "node:test";
import { createSessionFixture } from "../helpers/session-fixture";

test("Enforces novel-only catalog queries and retired chapter-pages policy endpoint", async () => {
  const f = await createSessionFixture();
  try {
    // 1. Direct chapter-pages media policy endpoint is retired and returns 404
    const retiredPolicyRes = await f.h.request({
      method: "GET",
      path: "/api/v1/media/policies/chapter-pages",
      token: f.session.accessToken,
    });
    assert.equal(
      retiredPolicyRes.status,
      404,
      `Expected 404 for retired policy route, got ${retiredPolicyRes.status}`,
    );

    // Unauthenticated request to retired policy route also returns 404
    const unauthPolicyRes = await f.h.request({
      method: "GET",
      path: "/api/v1/media/policies/chapter-pages",
    });
    assert.equal(unauthPolicyRes.status, 404);

    // 2. Home endpoint rejects comic medium with 400
    const comicHomeRes = await f.h.request({
      method: "GET",
      path: "/api/v1/home?medium=comic",
    });
    assert.equal(
      comicHomeRes.status,
      400,
      `Expected 400 for comic home filter, got ${comicHomeRes.status}`,
    );

    // Home endpoint accepts default novel medium with 200
    const defaultHomeRes = await f.h.request({
      method: "GET",
      path: "/api/v1/home",
    });
    assert.equal(defaultHomeRes.status, 200);
    assert.equal(defaultHomeRes.body.data.medium, "novel");

    // 3. Discovery works search rejects comic medium with 400
    const comicWorksRes = await f.h.request({
      method: "GET",
      path: "/api/v1/works?medium=comic",
    });
    assert.equal(
      comicWorksRes.status,
      400,
      `Expected 400 for comic works filter, got ${comicWorksRes.status}`,
    );

    // 4. Catalog work resolution rejects non-novel medium with 404
    const comicResolveRes = await f.h.request({
      method: "GET",
      path: "/api/v1/catalog/works/comic/nonexistent-story",
    });
    assert.equal(
      comicResolveRes.status,
      404,
      `Expected 404 for comic slug resolution, got ${comicResolveRes.status}`,
    );
  } finally {
    await f.h.close();
  }
});
