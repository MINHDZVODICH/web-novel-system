import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { createSessionFixture } from "../helpers/session-fixture";
import { backupPolicies, blocks, putPolicy } from "./fixtures";
const message = "The policy is currently unavailable. Please try again later.";
test("public policy reads return DB data to Guest and Member without writes or caching", async () => {
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    const row = await putPolicy(h.db);
    const before = [
      await h.db.policyRevision.count(),
      await h.db.authorAcceptance.count(),
    ];
    for (const token of [undefined, f.session.accessToken]) {
      const r = await h.request({
        method: "GET",
        path: "/api/v1/policies/rules",
        token,
      });
      assert.equal(r.status, 200);
      assert.equal(r.headers["cache-control"], "no-store");
      assert.deepEqual(r.body.data, {
        slug: "rules",
        blocks,
        version: 1,
        updatedAt: row.updatedAt.toISOString(),
      });
    }
    assert.deepEqual(
      [await h.db.policyRevision.count(), await h.db.authorAcceptance.count()],
      before,
    );
    assert.equal(
      (await h.request({ method: "GET", path: "/api/v1/policies/missing" }))
        .status,
      404,
    );
  } finally {
    await restore();
    await h.close();
  }
});
test("missing, oversized, malformed stored policies fail closed with neutral errors", async () => {
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    await h.db.policyRevision.deleteMany({ where: { slug: "rules" } });
    await h.db.policyDocument.deleteMany({ where: { slug: "rules" } });
    const check = async (status: number) => {
      const r = await h.request({
        method: "GET",
        path: "/api/v1/policies/rules",
      });
      assert.equal(r.status, status);
      assert.equal(r.headers["cache-control"], "no-store");
      if (status === 503) {
        assert.equal(r.body.error.code, "POLICY_503");
        assert.equal(r.body.error.message, message);
      }
    };
    await check(503);
    for (const content of [
      [
        { tag: "h1", text: "Heading" },
        { tag: ["p"], text: "Malformed tag" },
      ],
      [
        { tag: "h1", text: "x" },
        ...Array.from({ length: 10 }, () => ({
          tag: "p",
          text: "x".repeat(10000),
        })),
      ],
      [],
      [{ tag: "p", text: "wrong" }],
      [{ tag: "h1", text: "   " }],
      [{ tag: "h1", text: "x", html: "secret" }],
      Array.from({ length: 201 }, () => ({ tag: "h1", text: "x" })),
      [{ tag: "h1", text: "x".repeat(10001) }],
      Array.from({ length: 11 }, () => ({
        tag: "h1",
        text: "x".repeat(10000),
      })),
    ]) {
      await putPolicy(h.db, "rules", content);
      await check(503);
    }
    for (const content of [
      Array.from({ length: 200 }, () => ({ tag: "h1", text: "x" })),
      [{ tag: "h1", text: "x".repeat(10000) }],
      Array.from({ length: 10 }, () => ({
        tag: "h1",
        text: "x".repeat(10000),
      })),
    ]) {
      await putPolicy(h.db, "rules", content);
      await check(200);
    }
    await assert.rejects(putPolicy(h.db, "rules", blocks, 0));
  } finally {
    await restore();
    await h.close();
  }
});
test("DB connection errors return POLICY_503 without infrastructure secrets", async () => {
  const f = await createSessionFixture(),
    h = f.h,
    delegate = h.db.policyDocument,
    original = delegate.findUnique;
  try {
    delegate.findUnique = async () => {
      throw new Prisma.PrismaClientKnownRequestError("credential secret SQL", {
        code: "P1001",
        clientVersion: "test",
      });
    };
    const r = await h.request({
      method: "GET",
      path: "/api/v1/policies/privacy",
    });
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, "POLICY_503");
    assert.equal(r.body.error.message, message);
    assert.equal(r.headers["cache-control"], "no-store");
    assert.ok(!JSON.stringify(r.body).includes("secret"));
  } finally {
    delegate.findUnique = original;
    await h.close();
  }
});

test("policy mapper rejects invalid timestamps/versions and returns only allowed fields", async () => {
  const { parsePolicyDocument } =
    await import("../../src/features/policies/policy-document");
  const row = {
    slug: "rules",
    blocks,
    version: 1,
    updatedAt: new Date("2026-11-13T00:00:00Z"),
    internal: "private",
  };
  assert.deepEqual(parsePolicyDocument(row, "rules"), {
    slug: "rules",
    blocks,
    version: 1,
    updatedAt: "2026-11-13T00:00:00.000Z",
  });
  for (const change of [
    { version: 1.5 },
    { version: 0 },
    { version: Number.MAX_SAFE_INTEGER + 1 },
    { updatedAt: new Date(NaN) },
    { slug: "privacy" },
  ])
    assert.throws(() => parsePolicyDocument({ ...row, ...change }, "rules"));
});

test("actual PostgreSQL connection refusal maps to neutral policy unavailability", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const url = new URL(process.env.TEST_DATABASE_URL!);
  url.port = "1";
  const unavailable = new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url.toString(),
      connectionTimeoutMillis: 100,
    }),
  });
  const f = await createSessionFixture(),
    h = f.h,
    delegate = h.db.policyDocument,
    original = delegate.findUnique;
  try {
    delegate.findUnique = async () =>
      unavailable.policyDocument.findUnique({ where: { slug: "rules" } });
    const r = await h.request({
      method: "GET",
      path: "/api/v1/policies/rules",
    });
    assert.equal(r.status, 503);
    assert.equal(r.body.error.code, "POLICY_503");
    assert.equal(r.body.error.message, message);
  } finally {
    delegate.findUnique = original;
    await unavailable.$disconnect();
    await h.close();
  }
});

test("policy block tags must be primitive strings, never coercible JSON arrays", async () => {
  const { parsePolicyDocument } =
    await import("../../src/features/policies/policy-document");
  for (const tag of [["p"], ["h1"], {}, null, 1, true])
    assert.throws(() =>
      parsePolicyDocument(
        {
          slug: "rules",
          version: 1,
          updatedAt: new Date(),
          blocks: [
            { tag: "h1", text: "Heading" },
            { tag, text: "Invalid tag" },
          ],
        },
        "rules",
      ),
    );
});
