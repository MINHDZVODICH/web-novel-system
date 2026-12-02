import { Pool } from "pg";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required");
const cli = fileURLToPath(
  new URL("../node_modules/prisma/build/index.js", import.meta.url),
);
const run = (args: string[]) =>
  execFileSync(process.execPath, [cli, ...args], {
    stdio: "inherit",
    env: process.env,
  });
async function main() {
  const pool = new Pool({ connectionString: url });
  try {
    const tables = (
      await pool.query(
        "SELECT tablename FROM pg_tables WHERE schemaname='public'",
      )
    ).rows.map((r) => r.tablename as string);
    const migrations = tables.includes("_prisma_migrations")
      ? Number(
          (await pool.query("SELECT COUNT(*) AS n FROM _prisma_migrations"))
            .rows[0].n,
        )
      : 0;
    const existing = tables.filter((t) => t !== "_prisma_migrations");
    if (migrations === 0 && existing.length) {
      if (!process.argv.includes("--adopt-staging"))
        throw new Error(
          "Existing database requires explicit --adopt-staging after checking its staging schema",
        );
      if (
        existing.some((t) => !["import_sources", "catalog_works"].includes(t))
      )
        throw new Error("Refusing baseline: unexpected existing tables");
      const expected: Record<string, string[]> = {
        import_sources: ["name", "checksum", "payload", "imported_at"],
        catalog_works: [
          "id",
          "source_key",
          "slug",
          "medium",
          "title",
          "metadata",
          "imported_at",
        ],
      };
      for (const [table, cols] of Object.entries(expected)) {
        const actual = (
          await pool.query(
            "SELECT column_name FROM information_schema.columns WHERE table_schema=$1 AND table_name=$2",
            ["public", table],
          )
        ).rows
          .map((r) => r.column_name)
          .sort();
        if (JSON.stringify(actual) !== JSON.stringify([...cols].sort()))
          throw new Error(
            "Refusing baseline: staging shape does not match the approved import schema",
          );
      }
      run(["migrate", "resolve", "--applied", "202611110000_import_staging"]);
    }
    run(["migrate", "deploy"]);
  } finally {
    await pool.end();
  }
}
void main().catch((error) => {
  console.error(
    error instanceof Error
      ? error.message.replace(
          /postgres(?:ql)?:\/\/[^\s]+/g,
          "[database URL redacted]",
        )
      : "Migration failed",
  );
  process.exitCode = 1;
});
