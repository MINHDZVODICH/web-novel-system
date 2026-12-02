import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { createHttpHarness } from "../helpers/http-harness";
import { FakeCredentialProvider } from "../helpers/fake-credential-provider";
import { assertTestDatabase } from "../helpers/test-database";
import { seedPublicPolicies } from "../../prisma/seed-public-policies";
import { restoreBackup } from "./browser-fixture-cli";
async function main() {
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  const file = process.env.UC133_POLICY_FIXTURE_FILE;
  if (!file) throw new Error("Missing fixture backup path");
  const h = await createHttpHarness({
    credentialProvider: new FakeCredentialProvider(),
  });
  let child: ReturnType<typeof spawn> | undefined;
  let stopping = false,
    backedUp = false;
  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    try {
      if (child && child.exitCode === null) {
        child.kill("SIGTERM");
        await Promise.race([
          new Promise((r) => child!.once("exit", r)),
          new Promise((r) => setTimeout(r, 3000)),
        ]);
        if (child.exitCode === null) child.kill("SIGKILL");
      }
      if (backedUp) await restoreBackup(h.db, file);
    } catch {
      console.error(
        "Restore failed; use documented restore command with backup.",
      );
      code = 1;
    } finally {
      await h.close();
      process.exit(code);
    }
  };
  process.once("SIGINT", () => void stop());
  process.once("SIGTERM", () => void stop());
  try {
    const documents = await h.db.policyDocument.findMany({
        where: { slug: { in: ["rules", "privacy"] } },
      }),
      revisions = await h.db.policyRevision.findMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        database: new URL(process.env.TEST_DATABASE_URL).pathname,
        documents,
        revisions,
      }),
      { flag: "wx", mode: 0o600 },
    );
    backedUp = true;
    await h.db.$transaction(async (tx) => {
      await tx.policyRevision.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
      await tx.policyDocument.deleteMany({
        where: { slug: { in: ["rules", "privacy"] } },
      });
    });
    await seedPublicPolicies(h.db, {
      rules: [{ tag: "h1", text: "DB rules sentinel v1" }],
      privacy: [{ tag: "h1", text: "DB privacy sentinel" }],
    });
    console.log("UC13.3 test API ready; policy backup: " + file);
    const frontend = resolve(__dirname, "../../../frontend");
    const next = resolve(frontend, "node_modules/next/dist/bin/next");
    const env = { ...process.env, API_INTERNAL_BASE_URL: h.baseUrl };
    // A dev HMR connection prevents genuine BFCache restoration in Chromium.
    // Build against this isolated API, then test the production document lifecycle.
    child = spawn(process.execPath, [next, "build"], {
      cwd: frontend,
      env,
      stdio: "inherit",
    });
    await new Promise<void>((done, fail) => {
      child!.once("error", fail);
      child!.once("exit", (code) =>
        code === 0 ? done() : fail(new Error("Fixture build failed")),
      );
    });
    child = spawn(
      process.execPath,
      [
        resolve(__dirname, "../../../frontend/node_modules/next/dist/bin/next"),
        "start",
        "--hostname",
        "127.0.0.1",
        "--port",
        "3113",
      ],
      {
        cwd: resolve(__dirname, "../../../frontend"),
        env: { ...process.env, API_INTERNAL_BASE_URL: h.baseUrl },
        stdio: "inherit",
      },
    );
    child.once("error", () => void stop(1));
    child.once("exit", (code) => {
      if (!stopping) void stop(code ?? 1);
    });
  } catch {
    await stop(1);
  }
}
main().catch(() => {
  console.error("Policy browser fixture failed to initialize.");
  process.exitCode = 1;
});
