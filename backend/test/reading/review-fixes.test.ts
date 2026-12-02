import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readingFixture } from "./helpers";
import { APP_CONFIG } from "../../src/config/env";
import { ReadingRatePolicy } from "../../src/features/reading/reading-rate-policy";
test("review_ip_gate counts unsuccessful requests, trusts only configured proxies and does not block content", async () => {
  const f = await readingFixture();
  try {
    const t = await f.start({ guest: true });
    const cookie = t.setCookie[0].split(";")[0];
    const cfg = f.h.resolve<any>(APP_CONFIG);
    cfg.readingPolicy = { ...cfg.readingPolicy, ipPerMinute: 2 };
    const rate = f.h.resolve<ReadingRatePolicy>(ReadingRatePolicy);
    const request = {
      socket: { remoteAddress: "127.0.0.1" },
      headers: { "x-forwarded-for": "192.0.2.1" },
    };
    const untrusted = rate.ipHash(request);
    assert.equal(
      untrusted,
      rate.ipHash({ ...request, headers: { "x-forwarded-for": "192.0.2.2" } }),
    );
    cfg.readingTrustedProxies = ["127.0.0.1"];
    assert.notEqual(
      rate.ipHash(request),
      rate.ipHash({ ...request, headers: { "x-forwarded-for": "192.0.2.2" } }),
    );
    const ip = "2001:db8:" + randomUUID().slice(0, 4) + "::1";
    const bad = () =>
      f.h.request({
        method: "POST",
        path: "/api/v1/reading/events",
        cookie,
        headers: { "X-Forwarded-For": ip },
        body: { ticket: "A".repeat(43), eventId: randomUUID(), kind: "view" },
      });
    assert.equal((await bad()).status, 404);
    assert.equal((await bad()).status, 404);
    const blocked = await bad();
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers["retry-after"]) > 0);
    assert.equal(
      (
        await f.h.request({
          method: "GET",
          path: `/api/v1/works/${f.workId}/chapters/${f.chapter.id}`,
        })
      ).status,
      200,
    );
    f.clock.advance(60001);
    assert.equal((await bad()).status, 404);
  } finally {
    await f.h.close();
  }
});
test("review_history_page does not acquire per-work locks across the complete history", async () => {
  const a = await readingFixture(),
    b = await readingFixture();
  try {
    for (const f of [a, b]) {
      const r = await a.h.request({
        method: "PUT",
        path: `/api/v1/me/history/${f.workId}`,
        token: a.session.accessToken,
        body: { chapterId: f.chapter.id, percent: 20, eventId: randomUUID() },
      });
      assert.equal(r.status, 200);
    }
    const { CatalogPublicReaderAccess } =
      await import("../../src/features/catalog/public-reader-access");
    const access = a.h.resolve<InstanceType<typeof CatalogPublicReaderAccess>>(
      CatalogPublicReaderAccess,
    );
    access.lockPublic = async () => {
      throw new Error("history page must not lock every work");
    };
    const page = await a.h.request({
      method: "GET",
      path: "/api/v1/me/history?limit=1",
      token: a.session.accessToken,
    });
    assert.equal(page.status, 200, JSON.stringify(page.body));
    assert.equal(page.body.data.items.length, 1);
    assert.equal(page.body.data.total, 2);
  } finally {
    await a.h.close();
    await b.h.close();
  }
});
