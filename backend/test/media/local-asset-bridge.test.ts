import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { LocalAssetBridgeMediaStorage } from "../../src/core/storage/local-asset-bridge-storage";
import type { AppConfig } from "../../src/config/env";
import type { MediaReconciliation, MediaStorage } from "../../src/core/storage/media-storage";

function createMockConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    databaseUrl: "postgresql://novelverse:secret@localhost:54511/wire_public_20261117_test",
    webOrigin: "http://127.0.0.1:3000",
    appUrl: "http://127.0.0.1:3000",
    port: 4000,
    nodeEnv: "development",
    jwtSigningKey: "01234567890123456789012345678901",
    jwtKeyId: "current",
    jwtPreviousKeys: {},
    resetTokenOutboxKey: Buffer.alloc(32),
    localAssetBridge: true,
    localAssetOrigin: "http://127.0.0.1:3000",
    ...overrides,
  };
}

test("Dev cover files require a valid signed URL and support deletion", async () => {
  const bridge = new LocalAssetBridgeMediaStorage(createMockConfig());
  const bytes = Buffer.from("verified cover bytes");
  const key = await bridge.saveLocalCover(randomUUID(), bytes, "image/png");
  const url = new URL(await bridge.signAccess(key, new Date(Date.now() + 60_000)));
  const name = url.pathname.split("/").at(-1)!;
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("signature")!;
  try {
    assert.deepEqual(await bridge.readSignedCover(name, expires, signature), bytes);
    assert.equal(await bridge.readSignedCover(name, expires, ""), null);
    assert.equal(await bridge.readSignedCover(name, expires + 1, signature), null);
    const stale = new URL(await bridge.signAccess(key, new Date(Date.now() - 1000)));
    assert.equal(await bridge.readSignedCover(name, Number(stale.searchParams.get("expires")), stale.searchParams.get("signature")!), null);
  } finally {
    await bridge.deleteVersion(key);
  }
  assert.equal(await bridge.readSignedCover(name, expires, signature), null);

  const webpKey = await bridge.saveLocalCover(randomUUID(), bytes, "image/webp");
  assert.match(webpKey, /^local-upload:[a-f0-9-]{36}\.webp$/);
  const webpUrl = new URL(await bridge.signAccess(webpKey, new Date(Date.now() + 60_000)));
  const webpName = webpUrl.pathname.split("/").at(-1)!;
  try {
    assert.deepEqual(
      await bridge.readSignedCover(
        webpName,
        Number(webpUrl.searchParams.get("expires")),
        webpUrl.searchParams.get("signature")!,
      ),
      bytes,
    );
  } finally {
    await bridge.deleteVersion(webpKey);
  }
});

function createSpyS3Storage(): MediaStorage & MediaReconciliation & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async createUpload() {
      calls.push("createUpload");
      return { assetId: "test", url: "https://s3.aws/upload", fields: {}, expiresAt: "2026-01-01" };
    },
    async readVersion() {
      calls.push("readVersion");
      return new Uint8Array([1, 2, 3]);
    },
    async writeVerified() {
      calls.push("writeVerified");
    },
    async writeStaging() {
      calls.push("writeStaging");
      return "v1";
    },
    async deleteVersion() {
      calls.push("deleteVersion");
    },
    async signAccess() {
      calls.push("signAccess");
      return "https://cloudfront.test/signed";
    },
    async listSourceVersions() {
      calls.push("listSourceVersions");
      return ["v1", "v2"];
    },
    async requeueVerification() {
      calls.push("requeueVerification");
    },
  };
}

test("LocalAssetBridgeMediaStorage strictly rejects production, disabled, and invalid configurations", () => {
  // Reject production even if localAssetBridge is true
  assert.throws(
    () => new LocalAssetBridgeMediaStorage(createMockConfig({ nodeEnv: "production" })),
    /LocalAssetBridgeMediaStorage is strictly prohibited in 'production' environment/,
  );

  // Reject staging or arbitrary environments
  assert.throws(
    () => new LocalAssetBridgeMediaStorage(createMockConfig({ nodeEnv: "staging" })),
    /LocalAssetBridgeMediaStorage is strictly prohibited in 'staging' environment/,
  );

  // Reject when localAssetBridge is false
  assert.throws(
    () => new LocalAssetBridgeMediaStorage(createMockConfig({ localAssetBridge: false })),
    /requires LOCAL_ASSET_BRIDGE=true/,
  );
});

test("LocalAssetBridgeMediaStorage resolves valid offline disk assets with trusted origin and URL encoding", async () => {
  const bridge = new LocalAssetBridgeMediaStorage(createMockConfig());
  const expiresAt = new Date(Date.now() + 300000);

  // chikari novel 860.webp exists on disk
  const url = await bridge.signAccess("local:assets/chikari-novels/860.webp", expiresAt);
  assert.equal(url, "http://127.0.0.1:3000/assets/chikari-novels/860.webp");

  // Also handles key without leading assets/
  const url2 = await bridge.signAccess("local:chikari-novels/860.webp", expiresAt);
  assert.equal(url2, "http://127.0.0.1:3000/assets/chikari-novels/860.webp");

  // Reads version offline directly from disk
  const bytes = await bridge.readVersion("local:assets/chikari-novels/860.webp", "local-dev");
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 67098);
});

test("LocalAssetBridgeMediaStorage strictly rejects path traversal, directory targets, and unsafe characters", async () => {
  const bridge = new LocalAssetBridgeMediaStorage(createMockConfig());

  // Directory traversal ../
  assert.throws(
    () => bridge.resolveLocalPath("local:../../package.json"),
    /Invalid or unsafe local asset path/,
  );

  // Encoded traversal %2e%2e
  assert.throws(
    () => bridge.resolveLocalPath("local:..%2e%2e/package.json"),
    /Invalid or unsafe local asset path/,
  );

  // Backslash traversal
  assert.throws(
    () => bridge.resolveLocalPath("local:..\\..\\package.json"),
    /Invalid or unsafe local asset path/,
  );

  // Windows drive letter
  assert.throws(
    () => bridge.resolveLocalPath("local:c:/windows/system32/cmd.exe"),
    /Invalid or unsafe local asset path/,
  );

  // Fragment or query string
  assert.throws(
    () => bridge.resolveLocalPath("local:chikari-novels/860.webp#fragment"),
    /Invalid or unsafe local asset path/,
  );
  assert.throws(
    () => bridge.resolveLocalPath("local:chikari-novels/860.webp?query=1"),
    /Invalid or unsafe local asset path/,
  );

  // Directory target
  assert.throws(
    () => bridge.resolveLocalPath("local:assets/chikari-novels"),
    /Directory target rejected/,
  );

  // Non-existent file
  assert.throws(
    () => bridge.resolveLocalPath("local:nonexistent-image.webp"),
    /does not exist/,
  );
});

test("LocalAssetBridgeMediaStorage strictly rejects symlink / junction sibling escape", () => {
  const tmpDir = mkdtempSync(join(tmpdir(), "bridge-symlink-test-"));
  try {
    const assetsDir = join(tmpDir, "assets");
    const siblingDir = join(tmpDir, "assets-sibling");
    mkdirSync(assetsDir, { recursive: true });
    mkdirSync(siblingDir, { recursive: true });

    // Put a valid PNG in the sibling directory
    const pngHeader = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);
    writeFileSync(join(siblingDir, "secret.png"), pngHeader);

    // Create a symlink or junction inside assets pointing to the sibling directory
    const junctionPath = join(assetsDir, "leak");
    symlinkSync(siblingDir, junctionPath, "junction");

    const bridge = new LocalAssetBridgeMediaStorage(
      createMockConfig({ localAssetRootDir: assetsDir }),
    );

    // Access through the symlink pointing outside assetsDir MUST be rejected by path.relative containment
    assert.throws(
      () => bridge.resolveLocalPath("local:leak/secret.png"),
      /Path outside assets directory rejected/,
    );
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("LocalAssetBridgeMediaStorage enforces trusted configured origin and never caller URL", async () => {
  const customConfig = createMockConfig({
    localAssetOrigin: "https://trusted-cdn.novelverse.local",
  });
  const bridge = new LocalAssetBridgeMediaStorage(customConfig);
  const url = await bridge.signAccess("local:chikari-novels/860.webp", new Date());
  assert.equal(url, "https://trusted-cdn.novelverse.local/assets/chikari-novels/860.webp");
});

test("LocalAssetBridgeMediaStorage prevents local keys from touching S3 operations", async () => {
  const spy = createSpyS3Storage();
  const bridge = new LocalAssetBridgeMediaStorage(createMockConfig(), spy);

  // 1. listSourceVersions returns empty array without calling S3
  const versions = await bridge.listSourceVersions("local:assets/chikari-novels/860.webp");
  assert.deepEqual(versions, []);
  assert.ok(!spy.calls.includes("listSourceVersions"), "Must not call S3 listSourceVersions");

  // 2. requeueVerification is a no-op without calling S3/SQS
  await bridge.requeueVerification("local:assets/chikari-novels/860.webp", "v1");
  assert.ok(!spy.calls.includes("requeueVerification"), "Must not call S3 requeueVerification");

  // 3. deleteVersion is a no-op for local assets without calling S3
  await bridge.deleteVersion("local:assets/chikari-novels/860.webp");
  assert.ok(!spy.calls.includes("deleteVersion"), "Must not call S3 deleteVersion");

  // 4. createUpload is rejected for local keys without calling S3
  await assert.rejects(
    () => bridge.createUpload({ id: "1", ownerId: "u1", key: "local:upload.jpg", mime: "image/jpeg", sizeBytes: 100 }),
    /createUpload is not supported for local assets/,
  );
  assert.ok(!spy.calls.includes("createUpload"), "Must not call S3 createUpload");

  // 5. Non-local keys cleanly delegate to S3
  const s3Versions = await bridge.listSourceVersions("staging/uploads/cover.jpg");
  assert.deepEqual(s3Versions, ["v1", "v2"]);
  assert.ok(spy.calls.includes("listSourceVersions"), "Non-local key must delegate to S3");
});
