import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { assertTestDatabase } from "../helpers/test-database";
for (const recent of [false, true])
  test(`daily_backfill_has_provable_coverage recent=${recent}`, async () => {
    assertTestDatabase(process.env.TEST_DATABASE_URL);
    const c = new Client({ connectionString: process.env.TEST_DATABASE_URL }),
      schema = "uc67_migration_" + randomUUID().replaceAll("-", "");
    await c.connect();
    try {
      await c.query(`CREATE SCHEMA "${schema}"`);
      await c.query(`SET search_path TO "${schema}"`);
      await c.query(
        `CREATE TABLE works(id uuid PRIMARY KEY);CREATE TABLE reading_events(id uuid PRIMARY KEY,work_id uuid REFERENCES works(id) ON DELETE CASCADE,kind text,state text,day date);CREATE TABLE public_work_metrics(work_id uuid PRIMARY KEY,view_count bigint);CREATE TABLE _prisma_migrations(migration_name text,finished_at timestamptz,rolled_back_at timestamptz);`,
      );
      const id = randomUUID();
      await c.query("INSERT INTO works VALUES($1)", [id]);
      await c.query(
        "INSERT INTO public_work_metrics VALUES($1,9007199254740993)",
        [id],
      );
      if (recent)
        await c.query(
          "INSERT INTO _prisma_migrations VALUES('202611120015_reader_activity',now()-interval '10 days',null)",
        );
      for (const [kind, state] of [
        ["view", "eligible"],
        ["view", "eligible"],
        ["complete", "eligible"],
        ["view", "quarantined"],
        ["view", "rejected"],
      ])
        await c.query(
          "INSERT INTO reading_events VALUES($1,$2,$3,$4,(now() AT TIME ZONE 'UTC')::date)",
          [randomUUID(), id, kind, state],
        );
      await c.query(
        "INSERT INTO reading_events VALUES($1,$2,'view','eligible','2020-01-01')",
        [randomUUID(), id],
      );
      await c.query(
        readFileSync(
          new URL(
            "../../prisma/migrations/202611130019_leaderboard_daily_views/migration.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      assert.equal(
        (
          await c.query(
            "SELECT views::text FROM public_work_view_daily_buckets WHERE work_id=$1 AND day=(now() AT TIME ZONE 'UTC')::date",
            [id],
          )
        ).rows[0].views,
        "2",
      );
      assert.equal(
        (
          await c.query(
            "SELECT views::text FROM public_work_view_daily_buckets WHERE day='2020-01-01'",
          )
        ).rows[0].views,
        "1",
      );
      const days = recent ? 10 : 34;
      assert.equal(
        (
          await c.query(
            `SELECT full_from=((now() AT TIME ZONE 'UTC')::date-${days}) AS ok FROM ranking_metric_coverage WHERE metric='work_daily_views'`,
          )
        ).rows[0].ok,
        true,
      );
      await assert.rejects(
        c.query(
          "INSERT INTO public_work_view_daily_buckets VALUES($1,current_date+1,-1)",
          [id],
        ),
      );
      await c.query("DELETE FROM works WHERE id=$1", [id]);
      assert.equal(
        (
          await c.query(
            "SELECT count(*)::int AS n FROM public_work_view_daily_buckets",
          )
        ).rows[0].n,
        0,
      );
    } finally {
      await c.query("SET search_path TO public");
      await c.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
      await c.end();
    }
  });
