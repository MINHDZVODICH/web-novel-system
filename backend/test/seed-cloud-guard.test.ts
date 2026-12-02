import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import sharp from "sharp";
import * as seedDev from "../scripts/seed-dev";
import {
  CONTINUOUS_WORKERS,
  RESTART_BACKOFF_MS,
  SCHEDULED_WORKERS,
  buildWorkerArgs,
  resolveBackendRoot,
  resolveWorkerSpawnArgs,
  runSupervisor,
} from "../scripts/workers-all";

const { assertSafeDatabaseUrl, prepareDevCompliantCover } = seedDev;

test("default assertSafeDatabaseUrl still rejects AWS RDS URLs", () => {
  assert.throws(
    () =>
      assertSafeDatabaseUrl(
        "postgresql://u:p@rds.amazonaws.com:5432/novelverse",
      ),
    /Invalid DATABASE_URL host/,
  );
});

test("assertCloudSeedConfig validates ALLOW_CLOUD_SEED, S3_MEDIA_BUCKET, AWS_REGION, passwords, and postgres URL", () => {
  const assertCloudSeedConfig = (seedDev as any).assertCloudSeedConfig;
  assert.equal(
    typeof assertCloudSeedConfig,
    "function",
    "assertCloudSeedConfig must be exported from scripts/seed-dev.ts",
  );

  const validUrl =
    "postgresql://appuser:supersecret@my-rds.cluster-123.ap-southeast-1.rds.amazonaws.com:5432/novelverse?sslmode=require";
  const baseEnv: NodeJS.ProcessEnv = {
    ALLOW_CLOUD_SEED: "true",
    S3_MEDIA_BUCKET: "novelverse-media-prod",
    AWS_REGION: "ap-southeast-1",
    SEED_ADMIN_PASSWORD: "AdminPassword123!",
  };

  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, ALLOW_CLOUD_SEED: "false" }),
    /ALLOW_CLOUD_SEED/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, ALLOW_CLOUD_SEED: undefined }),
    /ALLOW_CLOUD_SEED/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, S3_MEDIA_BUCKET: "" }),
    /S3_MEDIA_BUCKET/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, AWS_REGION: "   " }),
    /AWS_REGION/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, SEED_ADMIN_PASSWORD: "" }),
    /SEED_ADMIN_PASSWORD/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, SEED_ADMIN_PASSWORD: "short" }),
    /SEED_ADMIN_PASSWORD/,
  );
  assert.throws(
    () => assertCloudSeedConfig(validUrl, { ...baseEnv, SEED_DEMO_PASSWORD: "123" }),
    /SEED_DEMO_PASSWORD/,
  );
  assert.throws(
    () => assertCloudSeedConfig("mysql://u:p@rds.amazonaws.com:3306/db", baseEnv),
    /protocol/i,
  );
  assert.throws(
    () => assertCloudSeedConfig("not a url with secret_pw", baseEnv),
    (err: any) => {
      assert.ok(!err.message.includes("secret_pw"));
      return true;
    },
  );
  assert.throws(
    () => assertCloudSeedConfig("postgresql:///novelverse", baseEnv),
    /host/i,
  );

  const cfg = assertCloudSeedConfig(validUrl, {
    ...baseEnv,
    SEED_DEMO_PASSWORD: "DemoUserPass123",
  });
  assert.equal(cfg.databaseUrl, validUrl);
  assert.equal(cfg.s3MediaBucket, "novelverse-media-prod");
  assert.equal(cfg.awsRegion, "ap-southeast-1");
  assert.equal(cfg.adminPassword, "AdminPassword123!");
  assert.equal(cfg.demoPassword, "DemoUserPass123");

  const cfgNoDemo = assertCloudSeedConfig(validUrl, baseEnv);
  assert.equal(cfgNoDemo.demoPassword, undefined);
});

test("verifiedS3Key formats verified/{assetId}/{checksum}.{ext} and rejects local:assets/ or unsupported mime", () => {
  const verifiedS3Key = (seedDev as any).verifiedS3Key;
  assert.equal(
    typeof verifiedS3Key,
    "function",
    "verifiedS3Key must be exported from scripts/seed-dev.ts",
  );

  const assetId = "11111111-2222-5333-a444-555555555555";
  const checksum = "a".repeat(64);

  const jpgKey = verifiedS3Key(assetId, checksum, "image/jpeg");
  assert.equal(jpgKey, `verified/${assetId}/${checksum}.jpg`);
  assert.ok(!jpgKey.startsWith("local:assets/"));

  assert.equal(
    verifiedS3Key(assetId, checksum, "image/png"),
    `verified/${assetId}/${checksum}.png`,
  );
  assert.equal(
    verifiedS3Key(assetId, checksum, "image/webp"),
    `verified/${assetId}/${checksum}.webp`,
  );
  assert.throws(() => verifiedS3Key(assetId, checksum, "image/gif"));
});

test("uploadVerifiedCoverToS3 sends PutObjectCommand with IfNoneMatch=* and handles PreconditionFailed idempotently", async () => {
  const uploadVerifiedCoverToS3 = (seedDev as any).uploadVerifiedCoverToS3;
  assert.equal(
    typeof uploadVerifiedCoverToS3,
    "function",
    "uploadVerifiedCoverToS3 must be exported from scripts/seed-dev.ts",
  );

  const dir = mkdtempSync(join(tmpdir(), "cloud-seed-test-"));
  const filePath = join(dir, "cover.jpg");
  const bytes = await sharp({
    create: {
      width: 600,
      height: 800,
      channels: 3,
      background: { r: 20, g: 40, b: 80 },
    },
  })
    .jpeg()
    .toBuffer();
  writeFileSync(filePath, bytes);

  try {
    const sentCommands: any[] = [];
    const okClient = {
      async send(cmd: any) {
        sentCommands.push(cmd);
        return {};
      },
    };
    const key = "verified/asset-1/abc123.jpg";
    await uploadVerifiedCoverToS3(
      okClient,
      "test-bucket",
      key,
      filePath,
      "image/jpeg",
    );
    assert.equal(sentCommands.length, 1);
    assert.deepEqual(sentCommands[0].input, {
      Bucket: "test-bucket",
      Key: key,
      Body: bytes,
      ContentType: "image/jpeg",
      CacheControl: "private, max-age=300",
      IfNoneMatch: "*",
    });

    // Idempotent on PreconditionFailed (name or 412 status)
    const preconditionClient = {
      async send() {
        const err: any = new Error("At least one of the pre-conditions did not hold");
        err.name = "PreconditionFailed";
        err.$metadata = { httpStatusCode: 412 };
        throw err;
      },
    };
    await uploadVerifiedCoverToS3(
      preconditionClient,
      "test-bucket",
      key,
      filePath,
      "image/jpeg",
    );

    // Other errors must still propagate
    const failingClient = {
      async send() {
        const err: any = new Error("Access Denied");
        err.name = "AccessDenied";
        err.$metadata = { httpStatusCode: 403 };
        throw err;
      },
    };
    await assert.rejects(
      () =>
        uploadVerifiedCoverToS3(
          failingClient,
          "test-bucket",
          key,
          filePath,
          "image/jpeg",
        ),
      /Access Denied/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("prepareDevCompliantCover rejects temp dirs by default but permits tmpdir when allowTempDir=true", async () => {
  const sourcePath = resolve(__dirname, "../../storage/public/assets/chikari-novels/860.webp");
  const cloudTempDir = resolve(tmpdir(), `novelverse-cloud-covers-test-${Date.now()}`);

  try {
    const rejected = await prepareDevCompliantCover(
      "test-novel",
      sourcePath,
      "image/webp",
      763,
      1080,
      { devCoversDir: cloudTempDir },
    );
    assert.equal(rejected, null, "Default mode must reject devCoversDir outside storage/public/assets");

    const allowed = await (prepareDevCompliantCover as any)(
      "test-novel",
      sourcePath,
      "image/webp",
      763,
      1080,
      { devCoversDir: cloudTempDir, allowTempDir: true },
    );
    assert.ok(allowed, "allowTempDir=true must permit deriving covers into tmpdir");
    assert.equal(allowed.mime, "image/jpeg");
    assert.ok(allowed.width >= 600 && allowed.height >= 800);
    assert.ok(allowed.diskPath.startsWith(cloudTempDir) || allowed.diskPath.includes("novelverse-cloud-covers-test-"));
  } finally {
    rmSync(cloudTempDir, { recursive: true, force: true });
  }
});

test("runDevSeed with cloudS3 uploads cover to S3 verified key and writes sourceVersionId='cloud-seed' without 123456 fallback", async () => {
  const { runDevSeed, deterministicId, extractRealAssetMetadata } = seedDev;
  const mediaInserts: any[][] = [];
  const passwordInserts: Array<{ userId: string; hash: string }> = [];
  const adminInserts: any[][] = [];

  const mockClient = {
    async query(sql: string, params: any[] = []) {
      if (sql.includes("INSERT INTO taxonomies")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO users")) {
        if (sql.includes("'admin'")) {
          adminInserts.push(params);
        }
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO password_credentials")) {
        passwordInserts.push({ userId: params[0], hash: params[1] });
        return { rows: [] };
      }
      if (sql.includes("INSERT INTO authors")) {
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO media_assets")) {
        mediaInserts.push(params);
        return { rows: [{ id: params[0] }] };
      }
      if (sql.includes("INSERT INTO works")) {
        return { rows: [{ id: params[0] }] };
      }
      return { rows: [] };
    },
  };

  const s3Calls: any[] = [];
  const mockS3 = {
    async send(cmd: any) {
      s3Calls.push(cmd.input);
      return {};
    },
  };

  const novelSlug = "cloud-seed-test-novel";
  const authorSlug = "cloud-seed-author";
  const testInventory = {
    novels: new Map([
      [
        novelSlug,
        {
          slug: novelSlug,
          title: "Cloud Seed Novel",
          primaryAuthorSlug: authorSlug,
          synopsis: "Cloud seed synopsis",
          status: "releasing",
          type: "Novel",
          coverPath: "assets/chikari-novels/860.webp",
          rawSource: {},
          totalSourceChapters: 0,
          chaptersWithBody: [],
          genres: [],
          tags: [],
          coverMetadata: await extractRealAssetMetadata("assets/chikari-novels/860.webp"),
        },
      ],
    ]),
    taxonomies: new Map(),
    authors: new Map([[authorSlug, { slug: authorSlug, name: "Cloud Author" }]]),
  };

  const cloudDir = resolve(tmpdir(), `novelverse-cloud-unit-${Date.now()}`);
  try {
    const report = await runDevSeed(
      "postgresql://app:pw@rds.amazonaws.com:5432/novelverse",
      {
        client: mockClient,
        noCommit: true,
        inventory: testInventory as any,
        devCoversDir: cloudDir,
        allowTempDir: true,
        seedAdmin: true,
        adminPassword: "StrongCloudAdminPassword!",
        authorPassword: undefined,
        cloudS3: {
          bucket: "novelverse-media-bucket",
          region: "ap-southeast-1",
          s3Client: mockS3 as any,
        },
      },
    );

    assert.equal(report.works.inserted, 1);
    assert.equal(s3Calls.length, 1);
    const expectedAssetId = deterministicId("cover", `novel:${novelSlug}`);
    assert.ok(
      s3Calls[0].Key.startsWith(`verified/${expectedAssetId}/`),
      `S3 key must start with verified/${expectedAssetId}/, got ${s3Calls[0].Key}`,
    );
    assert.equal(s3Calls[0].Bucket, "novelverse-media-bucket");
    assert.equal(s3Calls[0].IfNoneMatch, "*");

    assert.equal(mediaInserts.length, 1);
    const mediaParams = mediaInserts[0];
    // params: [id, ownerId, sourceKey, declaredMime, declaredSize, state, sourceVersionId, verifiedObjectKey, ...]
    assert.equal(mediaParams[2], s3Calls[0].Key);
    assert.equal(mediaParams[6], "cloud-seed");
    assert.equal(mediaParams[7], s3Calls[0].Key);

    // Only admin user should get a password credential when authorPassword is undefined
    assert.equal(adminInserts.length, 1);
    assert.equal(passwordInserts.length, 1);
  } finally {
    rmSync(cloudDir, { recursive: true, force: true });
  }
});

test("workers-all supervisor specs map to existing backend scripts with expected intervals and backoff", () => {
  const backendRoot = resolveBackendRoot();
  const tsxCli = require.resolve("tsx/cli");

  assert.equal(RESTART_BACKOFF_MS, 5_000);
  assert.deepEqual(
    CONTINUOUS_WORKERS.map((w) => w.name),
    [
      "media:worker",
      "chapters:publication-worker",
      "chapters:import-worker",
      "auth:reset-worker",
    ],
  );
  assert.deepEqual(
    SCHEDULED_WORKERS.map((w) => ({
      name: w.name,
      args: w.args,
      intervalMs: w.intervalMs,
    })),
    [
      { name: "library:rating-worker", args: ["--once"], intervalMs: 900_000 },
      { name: "reading:maintenance", args: ["--once"], intervalMs: 3_600_000 },
      { name: "rankings:maintenance", args: ["--once"], intervalMs: 3_600_000 },
    ],
  );

  for (const worker of [...CONTINUOUS_WORKERS, ...SCHEDULED_WORKERS]) {
    const args = buildWorkerArgs(tsxCli, backendRoot, worker.scriptPath, []);
    assert.equal(args[0], tsxCli);
    assert.ok(
      existsSync(args[1]),
      `Worker entrypoint must exist on disk: ${args[1]}`,
    );
  }
});

async function waitUntil(
  predicate: () => boolean,
  timeoutMs: number = 5_000,
  intervalMs: number = 25,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`);
}

test("runSupervisor restarts crashed continuous worker after backoff and shuts down cleanly on SIGINT", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supervisor-restart-"));
  const logFile = join(dir, "runs.log");
  const scriptFile = join(dir, "crash-once-worker.ts");
  writeFileSync(
    scriptFile,
    `
import { appendFileSync, readFileSync } from "node:fs";
const logPath = ${JSON.stringify(logFile)};
appendFileSync(logPath, "boot\\n");
const count = readFileSync(logPath, "utf8").trim().split("\\n").length;
if (count === 1) {
  process.exit(1);
}
setInterval(() => {}, 1000);
`,
  );

  const signalTarget = new EventEmitter();
  try {
    const supervisorDone = (runSupervisor as any)({
      continuousWorkers: [{ name: "crash-test", scriptPath: scriptFile }],
      scheduledWorkers: [],
      restartBackoffMs: 80,
      shutdownGraceMs: 1_000,
      signalTarget,
    });

    await waitUntil(
      () =>
        existsSync(logFile) &&
        readFileSync(logFile, "utf8").trim().split("\n").length >= 2,
      8_000,
    );

    signalTarget.emit("SIGINT");
    await supervisorDone;

    const boots = readFileSync(logFile, "utf8").trim().split("\n").length;
    assert.equal(boots, 2, "Crashed continuous worker should restart once after backoff");
    assert.equal(signalTarget.listenerCount("SIGINT"), 0);
    assert.equal(signalTarget.listenerCount("SIGTERM"), 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runSupervisor passes --once to scheduled workers and skips overlapping runs", async () => {
  const dir = mkdtempSync(join(tmpdir(), "supervisor-sched-"));
  const logFile = join(dir, "scheduled.log");
  const scriptFile = join(dir, "slow-maint.ts");
  writeFileSync(
    scriptFile,
    `
import { appendFileSync } from "node:fs";
appendFileSync(${JSON.stringify(logFile)}, JSON.stringify(process.argv.slice(2)) + "\\n");
setTimeout(() => process.exit(0), 400);
`,
  );

  const signalTarget = new EventEmitter();
  try {
    const supervisorDone = (runSupervisor as any)({
      continuousWorkers: [],
      scheduledWorkers: [
        {
          name: "slow-maint",
          scriptPath: scriptFile,
          args: ["--once"],
          intervalMs: 40,
        },
      ],
      shutdownGraceMs: 1_000,
      signalTarget,
    });

    await waitUntil(() => existsSync(logFile), 5_000);
    // Let several 40ms interval ticks elapse while the 400ms job is still running
    await new Promise((r) => setTimeout(r, 180));

    signalTarget.emit("SIGTERM");
    await supervisorDone;

    const lines = readFileSync(logFile, "utf8").trim().split("\n");
    assert.equal(lines.length, 1, "Overlapping scheduled ticks must be skipped while previous cycle runs");
    assert.deepEqual(JSON.parse(lines[0]), ["--once"]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("runSupervisor escalates to SIGKILL after grace timeout even when SIGTERM set child.killed = true", async () => {
  const sentSignals: string[] = [];
  const fakeChild = new EventEmitter() as any;
  fakeChild.killed = false;
  fakeChild.exitCode = null;
  fakeChild.signalCode = null;
  fakeChild.kill = (sig: string) => {
    sentSignals.push(sig);
    fakeChild.killed = true;
    if (sig === "SIGKILL") {
      fakeChild.signalCode = "SIGKILL";
      queueMicrotask(() => fakeChild.emit("exit", null, "SIGKILL"));
    }
    return true;
  };

  const signalTarget = new EventEmitter();
  const supervisorDone = (runSupervisor as any)({
    continuousWorkers: [{ name: "hung-media", scriptPath: "ignored.ts" }],
    scheduledWorkers: [],
    restartBackoffMs: 5_000,
    shutdownGraceMs: 50,
    signalTarget,
    spawnWorker: () => fakeChild,
  });

  // Let supervisor register child and handlers
  await new Promise((r) => setTimeout(r, 20));
  signalTarget.emit("SIGTERM");
  await supervisorDone;

  assert.deepEqual(
    sentSignals,
    ["SIGTERM", "SIGKILL"],
    "Supervisor must escalate to SIGKILL after grace timeout even though SIGTERM set child.killed = true",
  );
  assert.equal(signalTarget.listenerCount("SIGINT"), 0);
  assert.equal(signalTarget.listenerCount("SIGTERM"), 0);
});

test("resolveWorkerSpawnArgs uses compiled JS in production when present and falls back to tsx", () => {
  const root = resolve("/app");
  const tsxCli = "/app/node_modules/tsx/dist/cli.mjs";

  assert.deepEqual(
    resolveWorkerSpawnArgs(
      tsxCli,
      root,
      "src/features/auth/password-reset-outbox-cli.ts",
      ["--flag"],
      "production",
      (p) => p === resolve(root, "dist/features/auth/password-reset-outbox-cli.js"),
    ),
    [resolve(root, "dist/features/auth/password-reset-outbox-cli.js"), "--flag"],
  );

  assert.deepEqual(
    resolveWorkerSpawnArgs(
      tsxCli,
      root,
      "src/features/auth/password-reset-outbox-cli.ts",
      ["--flag"],
      "production",
      () => false,
    ),
    [tsxCli, resolve(root, "src/features/auth/password-reset-outbox-cli.ts"), "--flag"],
  );

  assert.deepEqual(
    resolveWorkerSpawnArgs(
      tsxCli,
      root,
      "src/features/auth/password-reset-outbox-cli.ts",
      [],
      "development",
      () => true,
    ),
    [tsxCli, resolve(root, "src/features/auth/password-reset-outbox-cli.ts")],
  );
});

test("runSupervisor serializes distinct scheduled workers firing simultaneously", async () => {
  const events: string[] = [];
  let runningCount = 0;
  let maxConcurrent = 0;

  const signalTarget = new EventEmitter();
  const supervisorDone = (runSupervisor as any)({
    continuousWorkers: [],
    scheduledWorkers: [
      { name: "job-a", scriptPath: "a.ts", args: ["--once"], intervalMs: 25 },
      { name: "job-b", scriptPath: "b.ts", args: ["--once"], intervalMs: 25 },
    ],
    shutdownGraceMs: 500,
    signalTarget,
    spawnWorker: (name: string) => {
      const child = new EventEmitter() as any;
      child.exitCode = null;
      child.signalCode = null;
      child.kill = () => true;
      runningCount += 1;
      maxConcurrent = Math.max(maxConcurrent, runningCount);
      events.push(`start:${name}`);
      setTimeout(() => {
        runningCount -= 1;
        events.push(`end:${name}`);
        child.exitCode = 0;
        child.emit("exit", 0, null);
      }, 40);
      return child;
    },
  });

  await waitUntil(
    () => events.includes("end:job-a") && events.includes("end:job-b"),
    5_000,
  );
  signalTarget.emit("SIGTERM");
  await supervisorDone;

  assert.equal(
    maxConcurrent,
    1,
    `Expected serialized scheduled jobs, observed events: ${events.join(", ")}`,
  );
});
