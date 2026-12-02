import { assertTestDatabase } from "../test/helpers/test-database";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const url = process.env.TEST_DATABASE_URL;
assertTestDatabase(url);
execFileSync(
  process.execPath,
  [
    "--import",
    "tsx",
    fileURLToPath(new URL("./migrate.ts", import.meta.url)),
    "--adopt-staging",
  ],
  { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } },
);
