import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createSessionFixture } from "../helpers/session-fixture";
import { backupPolicies, blocks, putPolicy } from "./fixtures";
const content = {
  rules: blocks,
  privacy: [{ tag: "h1", text: "Privacy sentinel" }],
};
async function clear(db: any) {
  await db.policyRevision.deleteMany({
    where: { slug: { in: ["rules", "privacy"] } },
  });
  await db.policyDocument.deleteMany({
    where: { slug: { in: ["rules", "privacy"] } },
  });
}
test("seed copies baseline exactly, creates both policies once, serializes concurrent calls and preserves author terms", async () => {
  const { seedPublicPolicies } =
    await import("../../prisma/seed-public-policies");
  const baseline = JSON.parse(
    readFileSync(
      new URL("../../content/public-policies.json", import.meta.url),
      "utf8",
    ),
  );
  assert.deepEqual(
    baseline,
    JSON.parse(
      readFileSync(
        new URL(
          "../../../frontend/data/public/reference/info-pages.json",
          import.meta.url,
        ),
        "utf8",
      ),
    ),
  );
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    await clear(h.db);
    await assert.rejects(
      seedPublicPolicies(h.db, {
        ...content,
        rules: [
          { tag: "h1", text: "Heading" },
          { tag: ["p"], text: "Invalid" },
        ],
      }),
    );
    const terms = await h.db.policyDocument.findUnique({
        where: { slug: "author-terms" },
      }),
      acceptances = await h.db.authorAcceptance.count();
    const results = await Promise.all([
      seedPublicPolicies(h.db, content),
      seedPublicPolicies(h.db, content),
    ]);
    assert.equal(
      results.reduce((n, r) => n + r.created.length, 0),
      2,
    );
    const rows = await h.db.policyDocument.findMany({
      where: { slug: { in: ["rules", "privacy"] } },
      orderBy: { slug: "asc" },
    });
    assert.equal(rows.length, 2);
    assert.equal(
      await h.db.policyRevision.count({
        where: { slug: { in: ["rules", "privacy"] } },
      }),
      2,
    );
    assert.deepEqual(await seedPublicPolicies(h.db, content), {
      created: [],
      unchanged: ["rules", "privacy"],
    });
    assert.deepEqual(
      await h.db.policyDocument.findMany({
        where: { slug: { in: ["rules", "privacy"] } },
        orderBy: { slug: "asc" },
      }),
      rows,
    );
    assert.deepEqual(
      await h.db.policyDocument.findUnique({ where: { slug: "author-terms" } }),
      terms,
    );
    assert.equal(await h.db.authorAcceptance.count(), acceptances);
  } finally {
    await restore();
    await h.close();
  }
});
test("seed preserves v7, rejects inconsistent revisions and rolls back the whole pair", async () => {
  const { seedPublicPolicies } =
    await import("../../prisma/seed-public-policies");
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    await clear(h.db);
    await putPolicy(h.db, "privacy", blocks, 7);
    await h.db.policyRevision.create({
      data: { slug: "privacy", version: 7, blocks },
    });
    await seedPublicPolicies(h.db, content);
    assert.equal(
      (
        await h.db.policyDocument.findUniqueOrThrow({
          where: { slug: "privacy" },
        })
      ).version,
      7,
    );
    await clear(h.db);
    await putPolicy(h.db, "privacy", blocks, 7);
    await assert.rejects(seedPublicPolicies(h.db, content));
    assert.equal(
      await h.db.policyDocument.count({ where: { slug: "rules" } }),
      0,
    );
    await h.db.policyRevision.create({
      data: {
        slug: "privacy",
        version: 7,
        blocks: [{ tag: "h1", text: "different" }],
      },
    });
    await assert.rejects(seedPublicPolicies(h.db, content));
    assert.equal(
      await h.db.policyDocument.count({ where: { slug: "rules" } }),
      0,
    );
    await assert.rejects(
      h.db.policyRevision.create({
        data: { slug: "rules", version: 1, blocks },
      }),
    );
    for (const input of [
      {
        ...content,
        rules: [
          { tag: "h1", text: "Heading" },
          { tag: ["p"], text: "Invalid" },
        ],
      },
      { rules: blocks },
      { ...content, extra: [] },
      { ...content, privacy: [] },
    ])
      await assert.rejects(seedPublicPolicies(h.db, input));
  } finally {
    await restore();
    await h.close();
  }
});

test("seed CLI runs twice against isolated DB and fails safely without configuration", async () => {
  const { execFileSync, spawnSync } = await import("node:child_process");
  const f = await createSessionFixture(),
    h = f.h,
    restore = await backupPolicies(h.db);
  try {
    await clear(h.db);
    const call = () =>
      JSON.parse(
        execFileSync(
          process.execPath,
          ["--import", "tsx", "scripts/seed-public-policies.ts"],
          {
            env: {
              ...process.env,
              DATABASE_URL: process.env.TEST_DATABASE_URL,
            },
            encoding: "utf8",
          },
        ),
      );
    assert.deepEqual(call(), { created: ["rules", "privacy"], unchanged: [] });
    assert.deepEqual(call(), { created: [], unchanged: ["rules", "privacy"] });
    for (const DATABASE_URL of ["", "not-a-url"]) {
      const r = spawnSync(
        process.execPath,
        ["--import", "tsx", "scripts/seed-public-policies.ts"],
        { env: { ...process.env, DATABASE_URL }, encoding: "utf8" },
      );
      assert.equal(r.status, 1);
      assert.ok(r.stderr.includes("Public policy seed failed"));
      assert.ok(!r.stderr.includes("not-a-url"));
    }
  } finally {
    await restore();
    await h.close();
  }
});
