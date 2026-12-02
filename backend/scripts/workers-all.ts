import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

export interface ContinuousWorkerSpec {
  name: string;
  scriptPath: string;
}

export interface ScheduledWorkerSpec {
  name: string;
  scriptPath: string;
  args: string[];
  intervalMs: number;
}

export const RESTART_BACKOFF_MS = 5_000;
export const SHUTDOWN_GRACE_MS = 10_000;

export const CONTINUOUS_WORKERS: readonly ContinuousWorkerSpec[] = [
  { name: "media:worker", scriptPath: "src/features/media/media-worker.ts" },
  {
    name: "chapters:publication-worker",
    scriptPath: "src/features/chapters/publication-worker-cli.ts",
  },
  {
    name: "chapters:import-worker",
    scriptPath: "src/features/chapters/imports/import-worker-cli.ts",
  },
  {
    name: "auth:reset-worker",
    scriptPath: "src/features/auth/password-reset-outbox-cli.ts",
  },
];

export const SCHEDULED_WORKERS: readonly ScheduledWorkerSpec[] = [
  {
    name: "library:rating-worker",
    scriptPath: "src/features/library/rating-refresh-cli.ts",
    args: ["--once"],
    intervalMs: 900_000, // 15 minutes
  },
  {
    name: "reading:maintenance",
    scriptPath: "src/features/reading/reading-maintenance-cli.ts",
    args: ["--once"],
    intervalMs: 3_600_000, // 1 hour
  },
  {
    name: "rankings:maintenance",
    scriptPath: "src/features/rankings/ranking-cleanup-cli.ts",
    args: ["--once"],
    intervalMs: 3_600_000, // 1 hour
  },
];

export function resolveBackendRoot(): string {
  return resolve(__dirname, "..");
}

export function buildWorkerArgs(
  tsxCliPath: string,
  backendRoot: string,
  scriptPath: string,
  extraArgs: readonly string[] = [],
): string[] {
  return [tsxCliPath, resolve(backendRoot, scriptPath), ...extraArgs];
}

export function resolveWorkerSpawnArgs(
  tsxCliPath: string,
  backendRoot: string,
  scriptPath: string,
  extraArgs: readonly string[] = [],
  nodeEnv: string | undefined = process.env.NODE_ENV,
  fileExists: (path: string) => boolean = existsSync,
): string[] {
  if (nodeEnv === "production" && /^src\/.+\.ts$/.test(scriptPath)) {
    const compiledPath = resolve(
      backendRoot,
      "dist",
      scriptPath.slice("src/".length).replace(/\.ts$/, ".js"),
    );
    if (fileExists(compiledPath)) {
      return [compiledPath, ...extraArgs];
    }
  }
  return buildWorkerArgs(tsxCliPath, backendRoot, scriptPath, extraArgs);
}

export interface SupervisorOptions {
  continuousWorkers?: readonly ContinuousWorkerSpec[];
  scheduledWorkers?: readonly ScheduledWorkerSpec[];
  restartBackoffMs?: number;
  shutdownGraceMs?: number;
  signalTarget?: Pick<NodeJS.EventEmitter, "once" | "removeListener">;
  spawnWorker?: (
    name: string,
    scriptPath: string,
    extraArgs: readonly string[],
  ) => ChildProcess;
}

export async function runSupervisor(
  options: SupervisorOptions = {},
): Promise<void> {
  const backendRoot = resolveBackendRoot();
  const tsxCliPath = require.resolve("tsx/cli");
  const continuousWorkers = options.continuousWorkers ?? CONTINUOUS_WORKERS;
  const scheduledWorkers = options.scheduledWorkers ?? SCHEDULED_WORKERS;
  const restartBackoffMs = options.restartBackoffMs ?? RESTART_BACKOFF_MS;
  const shutdownGraceMs = options.shutdownGraceMs ?? SHUTDOWN_GRACE_MS;
  const signalTarget = options.signalTarget ?? process;

  let shuttingDown = false;
  const activeChildren = new Set<ChildProcess>();
  const inFlightScheduled = new Set<string>();
  const restartTimers = new Set<ReturnType<typeof setTimeout>>();
  const intervalTimers = new Set<ReturnType<typeof setInterval>>();
  let shutdownResolve: (() => void) | null = null;
  let forceTimer: ReturnType<typeof setTimeout> | null = null;
  let cleanupListeners = () => {};

  const completeShutdown = () => {
    if (forceTimer) {
      clearTimeout(forceTimer);
      forceTimer = null;
    }
    cleanupListeners();
    if (shutdownResolve) {
      const resolve = shutdownResolve;
      shutdownResolve = null;
      resolve();
    }
  };

  const checkShutdownComplete = () => {
    if (shuttingDown && activeChildren.size === 0) {
      completeShutdown();
    }
  };

  const spawnWorker = (
    name: string,
    scriptPath: string,
    extraArgs: readonly string[] = [],
  ): ChildProcess => {
    const child = options.spawnWorker
      ? options.spawnWorker(name, scriptPath, extraArgs)
      : spawn(
          process.execPath,
          resolveWorkerSpawnArgs(tsxCliPath, backendRoot, scriptPath, extraArgs),
          {
            cwd: backendRoot,
            stdio: "inherit",
            env: process.env,
          },
        );
    activeChildren.add(child);
    return child;
  };

  const startContinuous = (spec: ContinuousWorkerSpec) => {
    if (shuttingDown) return;
    console.log(`[workers-all] starting continuous worker ${spec.name}`);
    const child = spawnWorker(spec.name, spec.scriptPath);
    let settled = false;

    const scheduleRestart = (reason: string) => {
      if (settled) return;
      settled = true;
      activeChildren.delete(child);
      checkShutdownComplete();
      if (shuttingDown) return;
      console.error(
        `[workers-all] continuous worker ${spec.name} ${reason}; restarting in ${restartBackoffMs}ms`,
      );
      const timer = setTimeout(() => {
        restartTimers.delete(timer);
        startContinuous(spec);
      }, restartBackoffMs);
      restartTimers.add(timer);
    };

    child.on("error", (err) => {
      scheduleRestart(`failed (${err.message})`);
    });
    child.on("exit", (code, signal) => {
      scheduleRestart(`exited (code=${code}, signal=${signal})`);
    });
  };

  let scheduledChain: Promise<void> = Promise.resolve();

  const runScheduledOnce = (spec: ScheduledWorkerSpec): Promise<void> =>
    new Promise<void>((resolveCycle) => {
      if (shuttingDown) {
        inFlightScheduled.delete(spec.name);
        resolveCycle();
        return;
      }
      console.log(`[workers-all] running scheduled worker ${spec.name}`);
      const child = spawnWorker(spec.name, spec.scriptPath, spec.args);
      let settled = false;

      const finish = (reason: string) => {
        if (settled) return;
        settled = true;
        activeChildren.delete(child);
        inFlightScheduled.delete(spec.name);
        console.log(`[workers-all] scheduled worker ${spec.name} ${reason}`);
        checkShutdownComplete();
        resolveCycle();
      };

      child.on("error", (err) => {
        finish(`failed (${err.message})`);
      });
      child.on("exit", (code, signal) => {
        finish(`finished (code=${code}, signal=${signal})`);
      });
    });

  // Serialize scheduled maintenance jobs so multiple timers firing together do not spike worker RAM.
  const runScheduledCycle = (spec: ScheduledWorkerSpec) => {
    if (shuttingDown) return;
    if (inFlightScheduled.has(spec.name)) {
      console.warn(
        `[workers-all] skipping scheduled worker ${spec.name}: previous cycle still running`,
      );
      return;
    }
    inFlightScheduled.add(spec.name);
    scheduledChain = scheduledChain.then(() => runScheduledOnce(spec));
  };

  for (const spec of continuousWorkers) {
    startContinuous(spec);
  }

  for (const spec of scheduledWorkers) {
    const timer = setInterval(() => runScheduledCycle(spec), spec.intervalMs);
    intervalTimers.add(timer);
  }

  await new Promise<void>((resolveStop) => {
    shutdownResolve = resolveStop;

    const onSigInt = () => initiateShutdown("SIGINT");
    const onSigTerm = () => initiateShutdown("SIGTERM");
    cleanupListeners = () => {
      signalTarget.removeListener("SIGINT", onSigInt);
      signalTarget.removeListener("SIGTERM", onSigTerm);
    };

    const initiateShutdown = (signal: NodeJS.Signals) => {
      if (shuttingDown) return;
      shuttingDown = true;
      console.log(
        `[workers-all] received ${signal}; shutting down ${activeChildren.size} active worker(s)...`,
      );
      for (const timer of restartTimers) clearTimeout(timer);
      restartTimers.clear();
      for (const timer of intervalTimers) clearInterval(timer);
      intervalTimers.clear();

      if (activeChildren.size === 0) {
        completeShutdown();
        return;
      }

      forceTimer = setTimeout(() => {
        forceTimer = null;
        for (const child of activeChildren) {
          if (child.exitCode === null && child.signalCode === null) {
            try {
              child.kill("SIGKILL");
            } catch {
              // Child may have already exited
            }
          }
        }
        activeChildren.clear();
        completeShutdown();
      }, shutdownGraceMs);
      forceTimer.unref();

      for (const child of activeChildren) {
        try {
          child.kill(signal);
        } catch {
          // Child may have already exited
        }
      }
    };

    signalTarget.once("SIGINT", onSigInt);
    signalTarget.once("SIGTERM", onSigTerm);
  });
}

if (require.main === module) {
  if (process.argv.includes("--dry-run")) {
    const backendRoot = resolveBackendRoot();
    const tsxCliPath = require.resolve("tsx/cli");
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          backendRoot,
          tsxCliPath,
          restartBackoffMs: RESTART_BACKOFF_MS,
          continuousWorkers: CONTINUOUS_WORKERS,
          scheduledWorkers: SCHEDULED_WORKERS,
        },
        null,
        2,
      ),
    );
  } else {
    void runSupervisor().catch((err) => {
      console.error("[workers-all] supervisor error:", err);
      process.exitCode = 1;
    });
  }
}
