import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHmac, timingSafeEqual } from "node:crypto";
import { extname, isAbsolute, relative, resolve } from "node:path";
import type { AppConfig } from "../../config/env";
import {
  ImageInputTooLarge,
  type MediaReconciliation,
  type MediaStorage,
  type UploadAsset,
  type UploadGrant,
} from "./media-storage";

export function resolveDefaultAssetsDir(explicitDir?: string): string {
  if (explicitDir) {
    if (!existsSync(explicitDir)) {
      throw new Error(
        `Explicit local asset root directory does not exist: ${explicitDir}`,
      );
    }
    return realpathSync(explicitDir);
  }
  const candidates = [
    resolve(process.cwd(), "storage/public/assets"),
    resolve(process.cwd(), "../storage/public/assets"),
    resolve(__dirname, "../../../../storage/public/assets"),
    resolve(__dirname, "../../../../../storage/public/assets"),
    resolve(__dirname, "../../../../../../storage/public/assets"),
  ];
  for (const c of candidates) {
    if (existsSync(c)) {
      return realpathSync(c);
    }
  }
  throw new Error(
    "Local asset root directory could not be resolved automatically. Please set LOCAL_ASSET_ROOT_DIR.",
  );
}

export class LocalAssetBridgeMediaStorage
  implements MediaStorage, MediaReconciliation
{
  private readonly assetsRootDir: string;
  private readonly trustedOrigin: string;
  private readonly uploadRoot = resolve(__dirname, "../../../../storage/uploads");

  constructor(
    private readonly config: AppConfig,
    private readonly s3Storage?: MediaStorage & MediaReconciliation,
  ) {
    const allowedEnvs = ["development", "test"];
    if (!allowedEnvs.includes(config.nodeEnv)) {
      throw new Error(
        `LocalAssetBridgeMediaStorage is strictly prohibited in '${config.nodeEnv}' environment. Allowed environments: ${allowedEnvs.join(", ")}.`,
      );
    }
    if (!config.localAssetBridge) {
      throw new Error(
        "LocalAssetBridgeMediaStorage requires LOCAL_ASSET_BRIDGE=true.",
      );
    }

    this.assetsRootDir = resolveDefaultAssetsDir(config.localAssetRootDir);

    const origin = config.localAssetOrigin || config.webOrigin;
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin) {
      throw new Error(`Invalid local asset trusted origin: '${origin}'`);
    }
    this.trustedOrigin = origin;
  }

  resolveLocalPath(key: string): {
    resolvedPath: string;
    subPath: string;
    mime: "image/jpeg" | "image/png" | "image/webp";
    safeRelativeUrlPath: string;
  } {
    if (!key.startsWith("local:")) {
      throw new Error("Not a local asset key");
    }
    const rawSubPath = key.slice("local:".length);

    // Reject drive letters, colons, null bytes, backslashes, fragment/query chars, encoded traversal
    if (
      !rawSubPath ||
      /^[a-zA-Z]:|[\\#?\0]|(\.\.|\%2e\%2e)/i.test(rawSubPath)
    ) {
      throw new Error("Invalid or unsafe local asset path");
    }

    let subPath = rawSubPath.replace(/^\/+/, "");
    if (subPath.startsWith("assets/")) {
      subPath = subPath.slice("assets/".length);
    }
    if (!subPath || isAbsolute(subPath)) {
      throw new Error("Invalid local asset path");
    }

    const candidate = resolve(this.assetsRootDir, subPath);
    if (!existsSync(candidate)) {
      throw new Error(`Local asset file does not exist: ${subPath}`);
    }

    const stat = statSync(candidate);
    if (stat.isDirectory()) {
      throw new Error("Directory target rejected");
    }

    const real = realpathSync(candidate);

    // Strict path.relative containment check (prevents sibling prefix matches like assets-other and drive jumps)
    const rel = relative(this.assetsRootDir, real);
    if (rel.startsWith("..") || isAbsolute(rel) || rel === "") {
      throw new Error("Path outside assets directory rejected");
    }

    const ext = extname(real).toLowerCase();
    let mime: "image/jpeg" | "image/png" | "image/webp";
    if (ext === ".webp") {
      mime = "image/webp";
    } else if (ext === ".png") {
      mime = "image/png";
    } else if (ext === ".jpg" || ext === ".jpeg") {
      mime = "image/jpeg";
    } else {
      throw new Error(`Unsupported MIME type for local asset: ${ext}`);
    }

    // Canonical safe relative URL path with segment URL-encoding (neutralizes # ? %)
    const safeRelativeUrlPath = rel
      .split(/[\\/]+/)
      .map((seg) => encodeURIComponent(seg))
      .join("/");

    return { resolvedPath: real, subPath: rel, mime, safeRelativeUrlPath };
  }

  async signAccess(verifiedKey: string, expiresAt: Date): Promise<string> {
    if (verifiedKey.startsWith("local-upload:")) {
      const name = this.uploadName(verifiedKey);
      const expires = expiresAt.getTime();
      return `${this.config.webOrigin}/api/v1/media/local-files/${name}?expires=${expires}&signature=${this.signUpload(name, expires)}`;
    }
    if (verifiedKey.startsWith("local:")) {
      const { safeRelativeUrlPath } = this.resolveLocalPath(verifiedKey);
      return `${this.trustedOrigin}/assets/${safeRelativeUrlPath}`;
    }
    if (this.s3Storage) {
      return this.s3Storage.signAccess(verifiedKey, expiresAt);
    }
    throw new Error("S3 media storage is unavailable for non-local key");
  }

  async readVersion(
    key: string,
    versionId: string,
    maxBytes = 5242880,
  ): Promise<Uint8Array> {
    if (key.startsWith("local:")) {
      const { resolvedPath } = this.resolveLocalPath(key);
      const buf = readFileSync(resolvedPath);
      if (buf.length > maxBytes) {
        throw new ImageInputTooLarge("Local asset exceeds upload limits");
      }
      return new Uint8Array(buf);
    }
    if (this.s3Storage) {
      return this.s3Storage.readVersion(key, versionId, maxBytes);
    }
    throw new Error("S3 media storage is unavailable for non-local key");
  }

  async writeVerified(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ): Promise<void> {
    if (key.startsWith("local:")) {
      throw new Error("writeVerified is not supported for immutable local assets");
    }
    if (this.s3Storage) {
      return this.s3Storage.writeVerified(key, bytes, mime);
    }
    throw new Error("S3 media storage is unavailable");
  }

  async writeStaging(
    key: string,
    bytes: Uint8Array,
    mime: "image/jpeg" | "image/png" | "image/webp",
  ): Promise<string> {
    if (key.startsWith("local:")) {
      throw new Error("writeStaging is not supported for local assets");
    }
    if (this.s3Storage) {
      return this.s3Storage.writeStaging(key, bytes, mime);
    }
    throw new Error("S3 media storage is unavailable");
  }

  async deleteVersion(key: string, versionId?: string): Promise<void> {
    if (key.startsWith("local-upload:")) {
      await rm(resolve(this.uploadRoot, this.uploadName(key)), { force: true });
      return;
    }
    if (key.startsWith("local:")) {
      // Local disk bundled assets are immutable; no-op without calling S3
      return;
    }
    if (this.s3Storage) {
      return this.s3Storage.deleteVersion(key, versionId);
    }
    throw new Error("S3 media storage is unavailable");
  }

  async createUpload(asset: UploadAsset): Promise<UploadGrant> {
    if (asset.key.startsWith("local:")) {
      throw new Error("createUpload is not supported for local assets");
    }
    if (this.s3Storage) {
      return this.s3Storage.createUpload(asset);
    }
    throw new Error("S3 media storage is unavailable");
  }

  async listSourceVersions(key: string): Promise<string[]> {
    if (key.startsWith("local:")) {
      return [];
    }
    if (this.s3Storage) {
      return this.s3Storage.listSourceVersions(key);
    }
    return [];
  }

  async requeueVerification(key: string, versionId: string): Promise<void> {
    if (key.startsWith("local:")) {
      return;
    }
    if (this.s3Storage) {
      return this.s3Storage.requeueVerification(key, versionId);
    }
  }

  get acceptsLocalUploads() {
    return this.config.nodeEnv === "development" && !this.config.mediaBucket;
  }

  async saveLocalCover(id: string, bytes: Buffer, mime: string) {
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    const key = `local-upload:${id}.${ext}`;
    const name = this.uploadName(key);
    await mkdir(this.uploadRoot, { recursive: true });
    await writeFile(resolve(this.uploadRoot, name), bytes);
    return key;
  }

  async readSignedCover(name: string, expires: number, signature: string) {
    if (!this.acceptsLocalUploads || !/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(name) ||
        typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature) ||
        !Number.isSafeInteger(expires) || expires <= Date.now()) return null;
    const expected = this.signUpload(name, expires);
    if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"))) return null;
    try {
      return await readFile(resolve(this.uploadRoot, this.uploadName("local-upload:" + name)));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  private uploadName(key: string) {
    const name = key.slice("local-upload:".length);
    if (!/^[a-f0-9-]{36}\.(png|jpg|webp)$/.test(name)) throw new Error("Invalid local cover key");
    return name;
  }

  private signUpload(name: string, expires: number) {
    return createHmac("sha256", this.config.jwtSigningKey)
      .update(`local-cover:${name}:${expires}`).digest("hex");
  }
}
