import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { seedTestTerms } from "../helpers/author-fixture";

test("Issue 5: public author by slug canFollow reflects privacy and follow eligibility consistently with follow endpoint", async () => {
  const provider = new FakeCredentialProvider();
  const h = await createHttpHarness({ credentialProvider: provider });
  try {
    await seedTestTerms(h);

    const suffix = randomUUID().replace(/-/g, "").slice(0, 8);
    const username = ("auth" + suffix).slice(0, 20);
    const email = `${username}@example.test`;
    const password = "SecurePass123";

    // Register author user
    const reg = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: { username, email, password },
    });
    assert.equal(reg.status, 201);
    const login = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: username, password },
    });
    assert.equal(login.status, 200);
    const authorUser = login.body.data.user;
    const authorToken = login.body.data.accessToken as string;

    // Grant author access
    const enableAccess = await h.request({
      method: "POST",
      path: "/api/v1/me/author-access",
      token: authorToken,
      body: { accepted: true, termsVersion: 1 },
    });
    assert.equal(enableAccess.status, 200);

    // Create an author catalog record linked to authorUser.id
    const authorSlug = "author-" + suffix;
    await h.db.author.create({
      data: {
        id: randomUUID(),
        slug: authorSlug,
        name: "Test Author " + suffix,
        userId: authorUser.id,
      },
    });

    // 1. By default, publicProfile is true: canFollow should be true
    const res1 = await h.request({
      method: "GET",
      path: `/api/v1/authors/by-slug/${authorSlug}`,
    });
    assert.equal(res1.status, 200);
    assert.equal(res1.headers["cache-control"], "public, max-age=300");
    assert.equal(res1.body.data.canFollow, true, "Public active author must have canFollow: true");

    // 2. Set author privacy publicProfile to false: canFollow must become FALSE!
    const patchSettings = await h.request({
      method: "PATCH",
      path: "/api/v1/me/settings",
      token: authorToken,
      body: {
        expectedVersion: 1,
        privacy: {
          publicProfile: false,
          showComments: true,
          showPosts: true,
          showStatistics: true,
          showMangaTypes: true,
          showGenres: true,
          showReadingLog: true,
          enableWall: true,
        },
      },
    });
    assert.equal(patchSettings.status, 200);

    const res2 = await h.request({
      method: "GET",
      path: `/api/v1/authors/by-slug/${authorSlug}`,
    });
    assert.equal(res2.status, 200);
    assert.equal(res2.headers["cache-control"], "public, max-age=300");
    assert.equal(
      res2.body.data.canFollow,
      false,
      "Private author must have canFollow: false consistently with follow endpoint rejection",
    );

    // 3. Verify that attempting to follow this private author indeed fails with 404
    const readerSuffix = randomUUID().replace(/-/g, "").slice(0, 8);
    const rReg = await h.request({
      method: "POST",
      path: "/api/v1/auth/register",
      body: {
        username: "rdr" + readerSuffix,
        email: "rdr" + readerSuffix + "@example.test",
        password,
      },
    });
    assert.equal(rReg.status, 201);
    const rLog = await h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: "rdr" + readerSuffix, password },
    });
    const readerToken = rLog.body.data.accessToken as string;

    const followAttempt = await h.request({
      method: "PUT",
      path: `/api/v1/me/follows/${authorUser.id}`,
      token: readerToken,
      body: {},
    });
    assert.equal(followAttempt.status, 404, "Following private author must reject with 404");

    // 4. Set status to locked: canFollow must be false
    await h.db.user.update({
      where: { id: authorUser.id },
      data: { status: "locked" },
    });
    const res3 = await h.request({
      method: "GET",
      path: `/api/v1/authors/by-slug/${authorSlug}`,
    });
    assert.equal(res3.status, 200);
    assert.equal(res3.body.data.canFollow, false, "Locked author must have canFollow: false");
  } finally {
    await h.close();
  }
});
