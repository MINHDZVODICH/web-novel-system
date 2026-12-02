import assert from "node:assert/strict";
import { test, after } from "node:test";
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { Pool } from "pg";
const url = process.env.TEST_DATABASE_URL;
assert.ok(
  url,
  "TEST_DATABASE_URL is required; no silent integration-test skip",
);
assert.ok(
  new URL(url).pathname.endsWith("_test"),
  "only an isolated *_test database is allowed",
);
const pool = new Pool({ connectionString: url });
after(() => pool.end());

test("schema exposes real identity and author relations, without a password column", async () => {
  const expected = [
    "users",
    "refresh_families",
    "refresh_tokens",
    "author_access",
    "author_acceptances",
    "policy_documents",
    "policy_revisions",
    "audit_logs",
    "credential_operations",
    "author_restrictions",
  ];
  const { rows } = await pool.query(
    "SELECT tablename FROM pg_tables WHERE schemaname='public'",
  );
  for (const table of expected)
    assert.ok(
      rows.some((r) => r.tablename === table),
      `missing ${table}`,
    );
  const columns = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name='users'",
  );
  assert.equal(
    columns.rows.some((r) => /password/.test(r.column_name)),
    false,
  );
});
test("test database guard refuses normal dev database names", async () => {
  const { assertTestDatabase } = await import("../helpers/test-database");
  assert.throws(
    () => assertTestDatabase("postgresql://localhost/novelverse"),
    /test database/i,
  );
  assert.doesNotThrow(() => assertTestDatabase(url));
});
test("health readiness executes a DB query and the API boundary redacts exceptions", async () => {
  const { createApp } = await import("../../src/app.factory");
  const app = await createApp();
  await app.listen(0, "127.0.0.1");
  try {
    const base = await app.getUrl();
    assert.equal((await fetch(base + "/health/live")).status, 200);
    const ready = await fetch(base + "/health/ready");
    assert.equal(ready.status, 200);
    const missing = await fetch(base + "/api/v1/not-a-route");
    const body = await missing.json();
    assert.equal(missing.status, 404);
    assert.equal(body.success, false);
    assert.equal(missing.headers.get("x-request-id"), body.meta.requestId);
    assert.equal(body.stack, undefined);
    assert.equal(missing.headers.get("cache-control"), "no-store");
  } finally {
    await app.close();
  }
});
test("existing staging tables and rows survive application migrations", async () => {
  const { rows } = await pool.query(
    "SELECT to_regclass('public.import_sources')::text AS name",
  );
  assert.equal(rows[0].name, "import_sources");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const schema = "uc31_" + randomUUID().replaceAll("-", "");
    await client.query(`CREATE SCHEMA ${schema}`);
    await client.query(`SET LOCAL search_path TO ${schema}`);
    await client.query(
      "CREATE TABLE _prisma_migrations(migration_name text,finished_at timestamptz,rolled_back_at timestamptz)",
    );
    const dirs = readdirSync("prisma/migrations")
      .filter((x) => /^20/.test(x))
      .sort();
    for (const dir of dirs) {
      await client.query(
        readFileSync(`prisma/migrations/${dir}/migration.sql`, "utf8"),
      );
      if (dir === "202611110000_import_staging") {
        await client.query(
          "INSERT INTO import_sources(name,checksum,payload) VALUES('uc31-preserve-probe','keep-this-staging-row','{}'::jsonb)",
        );
      }
    }
    const marker = await client.query(
      "SELECT checksum FROM import_sources WHERE name='uc31-preserve-probe'",
    );
    assert.equal(marker.rows[0]?.checksum, "keep-this-staging-row");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("readiness reports unavailable when the configured DB cannot be reached", async () => {
  const { createApp } = await import("../../src/app.factory");
  const { APP_CONFIG, loadConfig } = await import("../../src/config/env");
  const config = loadConfig({
    ...process.env,
    DATABASE_URL: "postgresql://localhost:1/unreachable_test",
  });
  const app = await createApp([{ provide: APP_CONFIG, useValue: config }]);
  await app.listen(0, "127.0.0.1");
  try {
    const response = await fetch((await app.getUrl()) + "/health/ready");
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { status: "unavailable" });
  } finally {
    await app.close();
  }
});

test("database constraints reject invalid roles rather than trusting browser data", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await assert.rejects(
      client.query(
        "INSERT INTO users(id,username,username_key,email,email_key,display_name,role,updated_at) VALUES(gen_random_uuid(),'probe','probe','probe@example.test','probe@example.test','probe','root',now())",
      ),
      { code: "23514" },
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
test("configuration never accepts the documented placeholder as a JWT signing key", async () => {
  const { loadConfig } = await import("../../src/config/env");
  assert.throws(
    () =>
      loadConfig({
        DATABASE_URL: "postgresql://localhost/novelverse_test",
        WEB_ORIGIN: "http://127.0.0.1:3001",
        JWT_SIGNING_KEY: "CHANGE_ME_TO_A_RANDOM_SECRET_AT_LEAST_32_CHARACTERS",
      }),
    /JWT_SIGNING_KEY/,
  );
});
