import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import sharp from "sharp";
import { checkUc31Environment } from "../../scripts/check-uc31-environment";
import { createHttpHarness } from "../helpers/http-harness";
import { cleanupLiveUsers } from "./cleanup";
test(
  "UC3.1 live password authentication, S3 verifier, database and private owned reads",
  { timeout: 180000 },
  async () => {
    const readiness = await checkUc31Environment();
    const missing = readiness.checks.filter((c) => !c.ok).map((c) => c.name);
    assert.equal(missing.length, 0, "BLOCKED: " + missing.join(", "));
    assert.equal(
      process.env.UC31_LIVE,
      "1",
      "BLOCKED: set UC31_LIVE=1 only for configured disposable AWS test resources.",
    );
    const h = await createHttpHarness(),
      ids: string[] = [];
    const account = async () => {
      const suffix = randomUUID().replaceAll("-", "").slice(0, 12),
        username = "uc31" + suffix,
        password = "Uc31" + randomBytes(18).toString("base64url") + "9";
      const r = await h.request({
        method: "POST",
        path: "/api/v1/auth/register",
        body: { username, email: username + "@example.test", password },
      });
      assert.equal(r.status, 201);
      ids.push(r.body.data.id);
      const logged = await h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: { login: username, password },
      });
      assert.equal(logged.status, 200);
      const policy = await h.request({
        method: "GET",
        path: "/api/v1/policies/author-terms",
      });
      assert.equal(policy.status, 200);
      const enabled = await h.request({
        method: "POST",
        path: "/api/v1/me/author-access",
        token: logged.body.data.accessToken,
        body: { accepted: true, termsVersion: policy.body.data.version },
      });
      assert.equal(enabled.status, 200);
      return {
        username,
        password,
        session: logged.body.data,
        cookie: logged.setCookie[0].split(";")[0],
      };
    };
    try {
      const owner = await account(),
        token = owner.session.accessToken;
      const bytes = await sharp({
        create: { width: 600, height: 800, channels: 3, background: "#c9bba6" },
      })
        .png()
        .toBuffer();
      const grant = await h.request({
        method: "POST",
        path: "/api/v1/media/uploads",
        token,
        body: {
          purpose: "cover",
          fileName: "live-cover.png",
          contentType: "image/png",
          sizeBytes: bytes.length,
        },
      });
      assert.equal(grant.status, 201);
      const form = new FormData();
      for (const [key, value] of Object.entries(grant.body.data.upload.fields))
        form.append(key, String(value));
      form.append(
        "file",
        new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        "live-cover.png",
      );
      const uploaded = await fetch(grant.body.data.upload.url, {
        method: "POST",
        body: form,
        credentials: "omit",
      });
      assert.ok(uploaded.ok, "Live S3 upload must succeed.");
      const completionPath =
        "/api/v1/media/uploads/" + grant.body.data.assetId + "/completion";
      const deadline = Date.now() + 60000;
      while (true) {
        const completed = await h.request({
          method: "POST",
          path: completionPath,
          token,
          body: {},
        });
        if (completed.status === 200) break;
        assert.equal(completed.status, 409);
        assert.ok(
          Date.now() < deadline,
          "BLOCKED: live verification did not finish in sixty seconds; check Lambda/queues/worker.",
        );
        await new Promise((r) => setTimeout(r, 2000));
      }
      const taxonomy = await h.request({
        method: "GET",
        path: "/api/v1/taxonomies?kind=genre&limit=1",
      });
      assert.equal(taxonomy.status, 200);
      const input = {
          title: "Live UC31 " + randomUUID(),
          synopsis:
            "A disposable novel created by the live UC3.1 acceptance test.",
          medium: "novel",
          coverId: grant.body.data.assetId,
          genreIds: [taxonomy.body.data[0].id],
          warningIds: [],
          declaredContentRating: "safe",
        },
        key = randomUUID();
      // Drop the first committed HTTP body at the transport boundary; no mocked server/provider.
      const lost = await fetch(h.baseUrl + "/api/v1/works", {
        method: "POST",
        headers: {
          Origin: process.env.WEB_ORIGIN || "http://127.0.0.1:3001",
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
          "Idempotency-Key": key,
        },
        body: JSON.stringify(input),
      });
      assert.equal(lost.status, 201);
      await lost.body?.cancel();
      const replay = await h.request({
        method: "POST",
        path: "/api/v1/works",
        token,
        headers: { "Idempotency-Key": key },
        body: input,
      });
      assert.equal(replay.status, 201);
      const id = replay.body.data.id;
      assert.equal(
        await h.db.work.count({ where: { ownerId: owner.session.user.id } }),
        1,
      );
      assert.equal(replay.body.data.status, "draft");
      assert.equal(replay.body.data.visibility, "private");
      const list = await h.request({
        method: "GET",
        path: "/api/v1/me/works",
        token,
      });
      assert.equal(list.status, 200);
      assert.ok(list.body.data.some((w: any) => w.id === id));
      assert.equal(
        (
          await h.request({
            method: "GET",
            path: "/api/v1/works/" + id + "/manuscript",
            token,
          })
        ).status,
        200,
      );
      for (const lookup of [id, replay.body.data.slug])
        assert.equal(
          (await h.request({ method: "GET", path: "/api/v1/works/" + lookup }))
            .status,
          404,
        );
      const other = await account();
      assert.equal(
        (
          await h.request({
            method: "GET",
            path: "/api/v1/works/" + id + "/manuscript",
            token: other.session.accessToken,
          })
        ).status,
        404,
      );
      const access = await h.request({
        method: "GET",
        path: "/api/v1/media/" + grant.body.data.assetId + "/access",
        token,
      });
      assert.equal(access.status, 200);
      const served = await fetch(access.body.data.url);
      assert.ok(served.ok, "Live CloudFront signed delivery must succeed.");
      assert.equal(
        (await sharp(Buffer.from(await served.arrayBuffer())).metadata()).width,
        600,
      );
      assert.equal(
        (
          await h.request({
            method: "POST",
            path: "/api/v1/auth/logout",
            cookie: owner.cookie,
            body: {},
          })
        ).status,
        200,
      );
      assert.equal(
        (await h.request({ method: "GET", path: "/api/v1/me", token })).status,
        401,
      );
      const relogin = await h.request({
        method: "POST",
        path: "/api/v1/auth/login",
        body: { login: owner.username, password: owner.password },
      });
      assert.equal(relogin.status, 200);
      assert.equal(
        (
          await h.request({
            method: "GET",
            path: "/api/v1/works/" + id + "/manuscript",
            token: relogin.body.data.accessToken,
          })
        ).status,
        200,
      );
    } finally {
      try {
        await cleanupLiveUsers(h.db, ids);
      } finally {
        await h.close();
      }
    }
  },
);
