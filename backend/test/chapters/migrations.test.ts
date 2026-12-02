import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "pg";
import { readFileSync, readdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { assertTestDatabase } from "../helpers/test-database";
for (const staging of [false, true])
  test(`all migrations preserve ${staging ? "populated staging" : "empty database"} in isolated schema`, async () => {
    assertTestDatabase(process.env.TEST_DATABASE_URL);
    const client = new Client({
      connectionString: process.env.TEST_DATABASE_URL,
    });
    await client.connect();
    try {
      await client.query("BEGIN");
      const schema = "uc34_" + randomUUID().replaceAll("-", "");
      await client.query(`CREATE SCHEMA ${schema}`);
      await client.query(`SET LOCAL search_path TO ${schema}`);
      // Prisma creates its tracking table before applying migrations. This raw-SQL
      // schema fixture must provide the same history dependency without reading public.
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
        if (staging && dir === "202611110000_import_staging") {
          await client.query(
            "INSERT INTO import_sources(name,checksum,payload)VALUES('keep-me','checksum','{\"keep\":true}')",
          );
          await client.query(
            "INSERT INTO catalog_works(id,source_key,slug,medium,title,metadata)VALUES($1,'keep','keep','novel','Keep me','{}')",
            [randomUUID()],
          );
        }
      }
      if (staging) {
        assert.equal(
          (await client.query("SELECT name FROM import_sources")).rows[0].name,
          "keep-me",
        );
        assert.equal(
          (await client.query("SELECT title FROM catalog_works")).rows[0].title,
          "Keep me",
        );
      }
      assert.equal(
        (await client.query("SELECT count(*) FROM chapters")).rows[0].count,
        "0",
      );
    } finally {
      await client.query("ROLLBACK");
      await client.end();
    }
  });
