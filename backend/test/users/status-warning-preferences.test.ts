import { test } from "node:test";
import assert from "node:assert/strict";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("status warnings persist per account and per target across sessions", async () => {
  const f = await createCatalogFixture(),
    other = await createCatalogFixture();
  try {
    const path = "/api/v1/me/preferences/publication-status-warnings";
    const get = (token = f.session.accessToken) =>
      f.h.request({ method: "GET", path, token });
    assert.deepEqual((await get()).body.data, {
      completed: false,
      hiatus: false,
    });
    const set = await f.h.request({
      method: "PUT",
      path: path + "/completed",
      token: f.session.accessToken,
      body: { dismissed: true },
    });
    assert.equal(set.status, 200, JSON.stringify(set.body));
    assert.deepEqual(set.body.data, { completed: true, hiatus: false });
    const login = await f.h.request({
      method: "POST",
      path: "/api/v1/auth/login",
      body: { login: f.credentials.username, password: f.credentials.password },
    });
    assert.equal(login.status, 200);
    assert.deepEqual((await get(login.body.data.accessToken)).body.data, {
      completed: true,
      hiatus: false,
    });
    assert.deepEqual(
      (
        await other.h.request({
          method: "GET",
          path,
          token: other.session.accessToken,
        })
      ).body.data,
      { completed: false, hiatus: false },
    );
    assert.equal(
      (
        await f.h.request({
          method: "PUT",
          path: path + "/draft",
          token: f.session.accessToken,
          body: { dismissed: true },
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await f.h.request({
          method: "PUT",
          path: path + "/hiatus",
          token: f.session.accessToken,
          body: { dismissed: true, userId: other.session.user.id },
        })
      ).status,
      400,
    );
    assert.equal((await f.h.request({ method: "GET", path })).status, 401);
  } finally {
    await f.h.close();
    await other.h.close();
  }
});
