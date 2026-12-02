import { execFile, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const rootDir = resolve(fileURLToPath(new URL("..", import.meta.url)));
const backendEnv = resolve(rootDir, "backend/.env");
const dbCompose = resolve(rootDir, "backend/compose.yaml");
const aiCompose = resolve(rootDir, "infra/opencode/compose.yaml");
const concurrentlyBin = resolve(
  rootDir,
  "node_modules/concurrently/dist/bin/index.js",
);

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const npmShell = process.platform === "win32";

function runStep(cmd, args, opts = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(cmd, args, {
      cwd: rootDir,
      stdio: "inherit",
      ...opts,
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolvePromise();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with code ${code}`));
    });
  });
}

let dbStarted = false;
let aiStarted = false;
let stopping = false;

async function stopContainers() {
  if (stopping || (!dbStarted && !aiStarted)) return;
  stopping = true;

  const tasks = [];
  if (aiStarted) {
    console.log("\nStopping OpenCode container...");
    tasks.push(
      run(
        "docker",
        [
          "compose",
          "--project-name",
          "novel-ai-engine",
          "-f",
          aiCompose,
          "stop",
          "opencode",
        ],
        { cwd: rootDir, windowsHide: true },
      ).catch((err) => {
        console.error("Failed to stop OpenCode container:", err.message);
      }),
    );
  }
  if (dbStarted) {
    console.log("\nStopping PostgreSQL container...");
    tasks.push(
      run(
        "docker",
        ["compose", "--env-file", backendEnv, "-f", dbCompose, "stop", "postgres"],
        { cwd: rootDir, windowsHide: true },
      ).catch((err) => {
        console.error("Failed to stop PostgreSQL container:", err.message);
      }),
    );
  }
  await Promise.all(tasks);
}

async function main() {
  if (!existsSync(backendEnv)) {
    throw new Error(
      "Missing backend/.env. Copy backend/.env.example to backend/.env first.",
    );
  }

  console.log("Starting PostgreSQL container...");
  try {
    await runStep("docker", [
      "compose",
      "--env-file",
      backendEnv,
      "-f",
      dbCompose,
      "up",
      "-d",
      "--wait",
    ]);
    dbStarted = true;
  } catch (err) {
    console.error("\nUnable to start Docker PostgreSQL container.");
    throw err;
  }

  try {
    await runStep(npmCmd, ["--prefix", "frontend", "run", "ai:setup"], {
      shell: npmShell,
    });
    aiStarted = true;
    await runStep(
      npmCmd,
      ["--prefix", "frontend", "run", "ai:up", "--", "--wait", "--wait-timeout", "60"],
      { shell: npmShell },
    );

    const devChild = spawn(
      process.execPath,
      [
        concurrentlyBin,
        "--kill-others",
        "-n",
        "be,fe",
        "-c",
        "blue,magenta",
        "npm --prefix backend run dev",
        "npm --prefix frontend run dev",
      ],
      { cwd: rootDir, stdio: "inherit" },
    );

    const handleSignal = () => {
      if (!devChild.killed) {
        devChild.kill("SIGINT");
      }
    };

    process.on("SIGINT", handleSignal);
    process.on("SIGTERM", handleSignal);
    process.on("SIGBREAK", handleSignal);

    const exitCode = await new Promise((resolvePromise) => {
      devChild.on("exit", (code) => resolvePromise(code ?? 0));
      devChild.on("error", (err) => {
        console.error(err.message);
        resolvePromise(1);
      });
    });

    process.exitCode = exitCode;
  } finally {
    await stopContainers();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exitCode = 1;
});
