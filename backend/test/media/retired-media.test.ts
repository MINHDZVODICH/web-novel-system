import { test } from "node:test";
import assert from "node:assert/strict";
import { createCatalogFixture } from "../helpers/catalog-fixture";
test("deletion operational tables exist without foreign keys to works", async () => {
  const f = await createCatalogFixture();
  try {
    for (const table of [
      "retired_media",
      "work_object_cleanup_jobs",
      "work_deletion_receipts",
      "work_command_tombstones",
    ]) {
      const r = await f.h.db.$queryRawUnsafe<{ table: string | null }[]>(
        `SELECT to_regclass('${table}')::text AS table`,
      );
      assert.ok(r[0].table, table + " missing");
    }
    const refs = await f.h.db.$queryRaw<
      { name: string }[]
    >`SELECT c.conname AS name FROM pg_constraint c WHERE c.contype='f' AND c.confrelid='works'::regclass AND c.conrelid IN ('retired_media'::regclass,'work_object_cleanup_jobs'::regclass,'work_deletion_receipts'::regclass,'work_command_tombstones'::regclass)`;
    assert.equal(refs.length, 0);
  } finally {
    await f.h.close();
  }
});
