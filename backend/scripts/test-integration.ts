import { readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { assertTestDatabase } from "../test/helpers/test-database";
assertTestDatabase(process.env.TEST_DATABASE_URL);
const paths = [
  "policies",
  "auth",
  "users",
  "media",
  "catalog",
  "chapters",
  "library",
  "reading",
  "rankings",
  "integration",
].flatMap((dir) =>
  existsSync("test/" + dir)
    ? readdirSync("test/" + dir)
        .filter((n) => n.endsWith(".test.ts"))
        .sort()
        .map((n) => "test/" + dir + "/" + n)
    : [],
);
if (!paths.length) throw new Error("No integration tests found");
execFileSync(
  process.execPath,
  ["--import", "tsx", "--test", "--test-concurrency=1", ...paths],
  { stdio: "inherit", env: process.env },
);
