import { createHash, randomBytes, scrypt } from "node:crypto";
import {
  readFileSync,
  existsSync,
  writeFileSync,
  renameSync,
  mkdirSync,
  statSync,
  realpathSync,
} from "node:fs";
import {
  resolve,
  relative,
  isAbsolute,
  dirname,
} from "node:path";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import sharp from "sharp";

export function deterministicId(namespace: string, key: string): string {
  const h = createHash("sha256")
    .update(`novelverse-dev:${namespace}:${key}`)
    .digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function sanitizeUsername(raw: string, suffix: string = ""): string {
  let cleaned = raw.replace(/[^A-Za-z0-9_]/g, "_").replace(/_+/g, "_");
  if (cleaned.length < 3) cleaned = `u_${cleaned}`;
  let base = cleaned.slice(0, 22 - suffix.length);
  if (base.length < 3) base = `usr_${base}`;
  return `${base}${suffix}`.slice(0, 22);
}

export function redactUrl(raw: string | undefined): string {
  if (!raw) return "[missing DATABASE_URL]";
  try {
    const parsed = new URL(raw);
    if (parsed.password) parsed.password = "***";
    return parsed.toString();
  } catch {
    return "[malformed DATABASE_URL redacted]";
  }
}

export function assertSafeDatabaseUrl(databaseUrl: string | undefined): string {
  if (!databaseUrl || typeof databaseUrl !== "string" || !databaseUrl.trim()) {
    throw new Error(
      "DATABASE_URL environment variable is required. Hardcoded credentials and default fallbacks are strictly prohibited.",
    );
  }
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL (credentials redacted).");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(
      `Invalid DATABASE_URL protocol: '${url.protocol}'. Only 'postgres:' or 'postgresql:' is allowed.`,
    );
  }
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(
      `Invalid DATABASE_URL host: '${url.hostname}'. Must be strictly '127.0.0.1' or 'localhost'.`,
    );
  }
  if (url.port !== "54511") {
    throw new Error(
      `Invalid DATABASE_URL port: '${url.port}'. Must be strictly '54511'.`,
    );
  }
  const dbName = url.pathname.slice(1);
  if (
    dbName !== "wire_public_20261117" &&
    dbName !== "wire_public_20261117_test" &&
    !(process.env.NODE_ENV === "test" && dbName === "wire_public_seed_integration_test")
  ) {
    throw new Error(
      `Invalid DATABASE_URL database: '${dbName}'. Must be strictly 'wire_public_20261117' or 'wire_public_20261117_test'.`,
    );
  }
  return databaseUrl;
}

export interface CloudSeedConfig {
  databaseUrl: string;
  s3MediaBucket: string;
  awsRegion: string;
  adminPassword: string;
  demoPassword?: string;
}

function assertPostgresUrl(databaseUrl: string | undefined): URL {
  if (!databaseUrl || typeof databaseUrl !== "string" || !databaseUrl.trim()) {
    throw new Error(
      "DATABASE_URL environment variable is required. Hardcoded credentials and default fallbacks are strictly prohibited.",
    );
  }
  let url: URL;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL (credentials redacted).");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(
      `Invalid DATABASE_URL protocol: '${url.protocol}'. Only 'postgres:' or 'postgresql:' is allowed.`,
    );
  }
  if (!url.hostname || !url.hostname.trim()) {
    throw new Error("Invalid DATABASE_URL host: hostname must be non-empty.");
  }
  return url;
}

export function assertCloudSeedConfig(
  databaseUrl: string | undefined,
  env: NodeJS.ProcessEnv,
): CloudSeedConfig {
  if (env.ALLOW_CLOUD_SEED !== "true") {
    throw new Error("Cloud seed requires ALLOW_CLOUD_SEED=true.");
  }
  const s3MediaBucket = env.S3_MEDIA_BUCKET?.trim() || "";
  if (!s3MediaBucket) {
    throw new Error(
      "S3_MEDIA_BUCKET environment variable is required for --cloud-s3.",
    );
  }
  const awsRegion = env.AWS_REGION?.trim() || "";
  if (!awsRegion) {
    throw new Error(
      "AWS_REGION environment variable is required for --cloud-s3.",
    );
  }
  const adminPassword = env.SEED_ADMIN_PASSWORD ?? "";
  if (!adminPassword.trim() || adminPassword.length < 8) {
    throw new Error(
      "SEED_ADMIN_PASSWORD must be at least 8 characters for --cloud-s3.",
    );
  }
  let demoPassword: string | undefined;
  if (env.SEED_DEMO_PASSWORD !== undefined && env.SEED_DEMO_PASSWORD !== "") {
    if (!env.SEED_DEMO_PASSWORD.trim() || env.SEED_DEMO_PASSWORD.length < 8) {
      throw new Error(
        "SEED_DEMO_PASSWORD must be at least 8 characters when provided.",
      );
    }
    demoPassword = env.SEED_DEMO_PASSWORD;
  }

  assertPostgresUrl(databaseUrl);

  return {
    databaseUrl: databaseUrl!,
    s3MediaBucket,
    awsRegion,
    adminPassword,
    demoPassword,
  };
}

const VERIFIED_KEY_EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export function verifiedS3Key(
  assetId: string,
  checksum: string,
  mime: string,
): string {
  const ext = VERIFIED_KEY_EXT_BY_MIME[mime];
  if (!ext) {
    throw new Error(
      `Unsupported cover MIME type for verified S3 key: '${mime}'.`,
    );
  }
  if (!assetId || !checksum) {
    throw new Error("assetId and checksum are required for verified S3 key.");
  }
  return `verified/${assetId}/${checksum}.${ext}`;
}

export async function uploadVerifiedCoverToS3(
  client: Pick<S3Client, "send">,
  bucket: string,
  key: string,
  diskPath: string,
  mime: string,
): Promise<void> {
  const body = readFileSync(diskPath);
  try {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: mime,
        CacheControl: "private, max-age=300",
        IfNoneMatch: "*",
      }),
    );
  } catch (err: any) {
    if (
      err?.name === "PreconditionFailed" ||
      err?.$metadata?.httpStatusCode === 412
    ) {
      return;
    }
    throw err;
  }
}

export async function extractRealAssetMetadata(imagePath: string): Promise<{
  exists: boolean;
  resolvedDiskPath: string | null;
  sizeBytes: number | null;
  mime: string | null;
  checksum: string | null;
  width: number | null;
  height: number | null;
}> {
  const cleaned = imagePath.replace(/^\//, "");
  const candidates = [
    resolve(__dirname, "../../storage/public", cleaned),
    resolve(__dirname, "../../storage/public/assets", cleaned.replace(/^(assets\/)?/, "")),
    resolve(__dirname, "../../storage/public/assets", cleaned.replace(/^(assets\/)?public\//, "")),
  ];
  let foundPath: string | null = null;
  for (const c of candidates) {
    if (existsSync(c)) {
      foundPath = c;
      break;
    }
  }
  if (!foundPath) {
    // Honest missing file reporting: NO FALLBACK CHECKSUM OR FAKE DIMENSIONS!
    return {
      exists: false,
      resolvedDiskPath: null,
      sizeBytes: null,
      mime: null,
      checksum: null,
      width: null,
      height: null,
    };
  }

  try {
    const buf = readFileSync(foundPath);
    // Explicit magic bytes signature check (reject non-image / invalid payloads immediately)
    const png =
      buf.length >= 8 &&
      buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const jpeg =
      buf.length >= 3 && buf[0] === 255 && buf[1] === 216 && buf[2] === 255;
    const webp =
      buf.length >= 12 &&
      buf.toString("ascii", 0, 4) === "RIFF" &&
      buf.toString("ascii", 8, 12) === "WEBP";

    if (!png && !jpeg && !webp) {
      return {
        exists: false,
        resolvedDiskPath: null,
        sizeBytes: null,
        mime: null,
        checksum: null,
        width: null,
        height: null,
      };
    }

    // Use Sharp to decode actual image headers and verify structure/limits
    const image = sharp(buf, { failOn: "warning" });
    const metadata = await image.metadata();

    const width = metadata.width || null;
    const height = metadata.height || null;
    const format = metadata.format;
    const mime =
      format === "webp"
        ? "image/webp"
        : format === "png"
          ? "image/png"
          : format === "jpeg"
            ? "image/jpeg"
            : null;

    if (!mime || !width || !height || width < 1 || height < 1) {
      return {
        exists: false,
        resolvedDiskPath: null,
        sizeBytes: null,
        mime: null,
        checksum: null,
        width: null,
        height: null,
      };
    }

    const hash = createHash("sha256").update(buf).digest("hex");
    return {
      exists: true,
      resolvedDiskPath: foundPath,
      sizeBytes: buf.length,
      mime,
      checksum: hash,
      width,
      height,
    };
  } catch {
    // Corrupt files or decoder errors are rejected honestly
    return {
      exists: false,
      resolvedDiskPath: null,
      sizeBytes: null,
      mime: null,
      checksum: null,
      width: null,
      height: null,
    };
  }
}

export async function prepareDevCompliantCover(
  slug: string,
  sourceDiskPath: string,
  rawMime: string,
  rawWidth: number,
  rawHeight: number,
  options: {
    devCoversDir?: string;
    allowTempDir?: boolean;
  } = {},
): Promise<{
  sourceKey: string;
  diskPath: string;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
  sizeBytes: number;
  checksum: string;
} | null> {
  try {
    // 1. Validate safe slug (prevent traversal, non-alphanumeric/hyphen, excessive length)
    if (
      !slug ||
      typeof slug !== "string" ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ||
      slug.length > 180
    ) {
      return null;
    }

    // 2. Validate byte and pixel bounds
    if (
      typeof rawWidth !== "number" ||
      typeof rawHeight !== "number" ||
      !Number.isInteger(rawWidth) ||
      !Number.isInteger(rawHeight) ||
      rawWidth < 1 ||
      rawHeight < 1 ||
      BigInt(rawWidth) * BigInt(rawHeight) > 40000000n
    ) {
      return null;
    }

    // 3. Source file existence, size, and containment validation (including symlinks)
    if (
      !sourceDiskPath ||
      typeof sourceDiskPath !== "string" ||
      !existsSync(sourceDiskPath)
    ) {
      return null;
    }
    const sourceStat = statSync(sourceDiskPath);
    if (!sourceStat.isFile() || sourceStat.size <= 0 || sourceStat.size > 5242880) {
      return null;
    }

    const realSource = realpathSync(sourceDiskPath);
    const sourceRootDir = realpathSync(resolve(__dirname, "../../storage/public"));
    const relSource = relative(sourceRootDir, realSource);
    if (relSource.startsWith("..") || isAbsolute(relSource) || relSource === "") {
      return null; // Symlink / path traversal escaping source root
    }

    const sourceBytes = readFileSync(realSource);
    const sourceChecksum = createHash("sha256").update(sourceBytes).digest("hex");

    // 4. Check if source asset is already genuinely compliant (JPEG/PNG with >= 600x800)
    const isCompliantMime = rawMime === "image/jpeg" || rawMime === "image/png";
    const isCompliantDimensions = rawWidth >= 600 && rawHeight >= 800;
    const assetsRootDir = resolve(__dirname, "../../storage/public/assets");

    if (isCompliantMime && isCompliantDimensions) {
      const relToAssets = relative(assetsRootDir, realSource).replace(/\\/g, "/");
      if (!relToAssets.startsWith("..") && !isAbsolute(relToAssets)) {
        return {
          sourceKey: `local:assets/${relToAssets}`,
          diskPath: realSource,
          mime: rawMime as "image/jpeg" | "image/png",
          width: rawWidth,
          height: rawHeight,
          sizeBytes: sourceBytes.length,
          checksum: sourceChecksum,
        };
      }
    }

    // 5. Destination directory containment validation (including symlinks)
    const targetDir = options.devCoversDir
      ? resolve(options.devCoversDir)
      : resolve(assetsRootDir, "dev-covers");

    if (!existsSync(targetDir)) {
      mkdirSync(targetDir, { recursive: true });
    }
    const realDestDir = realpathSync(targetDir);
    const allowedDestRoot = options.allowTempDir
      ? realpathSync(tmpdir())
      : realpathSync(assetsRootDir);
    const relativeDestDir = relative(allowedDestRoot, realDestDir);
    if (
      relativeDestDir.startsWith("..") ||
      isAbsolute(relativeDestDir) ||
      (options.allowTempDir && relativeDestDir === "")
    ) {
      return null;
    }

    // 6. Cache derived files by source content (not just slug)
    // Filename incorporates the source checksum prefix to prevent adopting stale/unrelated JPGs
    const contentHashPrefix = sourceChecksum.slice(0, 16);
    const derivedFilename = `${slug}.${contentHashPrefix}.jpg`;
    const derivedDiskPath = resolve(realDestDir, derivedFilename);

    const relDest = relative(realDestDir, derivedDiskPath);
    if (relDest.startsWith("..") || isAbsolute(relDest)) {
      return null; // Destination traversal rejected
    }

    const relToAssets = relative(assetsRootDir, derivedDiskPath).replace(/\\/g, "/");
    const sourceKey = options.allowTempDir
      ? `tmp:${derivedFilename}`
      : `local:assets/${relToAssets}`;

    if (existsSync(derivedDiskPath)) {
      if (realpathSync(derivedDiskPath) !== derivedDiskPath) return null;
      try {
        const existingStat = statSync(derivedDiskPath);
        if (existingStat.isFile() && existingStat.size <= 5242880) {
          const existingBuf = readFileSync(derivedDiskPath);
          const existingHash = createHash("sha256").update(existingBuf).digest("hex");
          const existingMeta = await sharp(existingBuf).metadata();
          if (
            existingMeta.format === "jpeg" &&
            existingMeta.width &&
            existingMeta.width >= 600 &&
            existingMeta.height &&
            existingMeta.height >= 800 &&
            BigInt(existingMeta.width) * BigInt(existingMeta.height) <= 40000000n
          ) {
            return {
              sourceKey,
              diskPath: derivedDiskPath,
              mime: "image/jpeg",
              width: existingMeta.width,
              height: existingMeta.height,
              sizeBytes: existingBuf.length,
              checksum: existingHash,
            };
          }
        }
      } catch {
        // Fall through to re-derive if existing file is corrupt
      }
    }

    // 7. Derive compliant JPEG with sharp
    const scale = Math.max(600 / rawWidth, 800 / rawHeight, 1);
    const targetWidth = Math.round(rawWidth * scale);
    const targetHeight = Math.round(rawHeight * scale);
    if (BigInt(targetWidth) * BigInt(targetHeight) > 40000000n) {
      return null;
    }

    const { data, info } = await sharp(sourceBytes)
      .resize(targetWidth, targetHeight, { fit: "cover" })
      .jpeg({ quality: 90 })
      .toBuffer({ resolveWithObject: true });

    if (data.length > 5242880) {
      return null;
    }

    writeFileSync(derivedDiskPath, data);
    const checksum = createHash("sha256").update(data).digest("hex");

    return {
      sourceKey,
      diskPath: derivedDiskPath,
      mime: "image/jpeg",
      width: info.width,
      height: info.height,
      sizeBytes: data.length,
      checksum,
    };
  } catch {
    return null;
  }
}

export interface NovelChapterPayload {
  number: number;
  title: string;
  body: string;
  paragraphsCount: number;
  characterCount: number;
}

export interface NovelInventoryItem {
  slug: string;
  title: string;
  primaryAuthorSlug: string;
  synopsis: string;
  status: string;
  type: string;
  coverPath: string;
  rawSource: any;
  totalSourceChapters: number;
  chaptersWithBody: NovelChapterPayload[];
  genres: Array<{ slug: string; name: string }>;
  tags: Array<{ slug: string; name: string }>;
  coverMetadata: Awaited<ReturnType<typeof extractRealAssetMetadata>>;
}

export interface DryRunReport {
  timestamp: string;
  mode: "dry-run";
  guards: {
    enforcedHost: string;
    enforcedPort: string;
    allowedDatabases: string[];
    hardcodedFallbackAllowed: boolean;
  };
  novels: {
    totalDiscovered: number;
    withActualChapterBodies: number;
    metadataOnlyWithoutBodies: number;
    totalRealChapters: number;
    missingSynopsisCount: number;
    items: Array<{
      slug: string;
      title: string;
      author: string;
      coverFoundOnDisk: boolean;
      coverMime: string | null;
      coverWidth: number | null;
      coverHeight: number | null;
      coverBytes: number | null;
      totalSourceCatalogChapters: number;
      actualBodyChaptersCount: number;
      provenCounters: {
        views: number;
        bookmarks: number;
        ratingsCount: number;
        rating: number;
      };
      chapters: Array<{
        number: number;
        title: string;
        paragraphs: number;
        chars: number;
      }>;
    }>;
  };
  mediaAssets: {
    totalAssets: number;
    filesFoundOnDisk: number;
    missingFiles: number;
    stage: string;
    verifiedReadyCount: number;
  };
  taxonomies: {
    genresCount: number;
    tagsCount: number;
  };
  authors: {
    totalNovelAuthors: number;
  };
}

export function atomicWriteJson(filePath: string, data: any): void {
  const tmpPath = `${filePath}.tmp.${Date.now()}`;
  writeFileSync(tmpPath, JSON.stringify(data, null, 2));
  renameSync(tmpPath, filePath);
}

export interface SeedReport {
  taxonomies: {
    total: number;
    inserted: number;
    reused: number;
    genres: number;
    tags: number;
  };
  users: {
    total: number;
    inserted: number;
    reused: number;
    skipped: number;
    authors: number;
  };
  authors: {
    total: number;
    inserted: number;
    reused: number;
    skipped: number;
  };
  works: {
    total: number;
    novels: number;
    inserted: number;
    reused: number;
    skipped: number;
    withRealBodies: number;
    metadataOnly: number;
    skippedCollisions: number;
  };
  chapters: {
    total: number;
    inserted: number;
    reused: number;
    withRealBodies: number;
    emptyBodies: number;
  };
  mediaAssets: {
    totalAssets: number;
    inserted: number;
    reused: number;
    skipped: number;
    filesFoundOnDisk: number;
    missingFiles: number;
    stagedPending: number;
    verifiedReady: number;
  };
  canonicalMapping?: Record<
    string,
    { workId: string; serverSlug: string; medium: string; title: string }
  >;
  rankingsCoverage: { fullFrom: string | null };
  dailyViews: { totalBuckets: number };
  dailyAchievements: { totalBuckets: number };
}

export function loadNovelSourceData() {
  const contentTaxPath = resolve(__dirname, "../content/taxonomies.json");
  const frontendRefCatalog = resolve(
    __dirname,
    "../../frontend/data/public/reference/catalog.json",
  );
  const chikariNovelsPath = resolve(
    __dirname,
    "../../frontend/data/public/chikari/chikari-novels.json",
  );
  const readersJsonPath = resolve(
    __dirname,
    "../../frontend/data/public/reference/readers.json",
  );
  const readerRefPath = resolve(
    __dirname,
    "../../frontend/data/public/reference/reader-reference.json",
  );

  const contentTax = existsSync(contentTaxPath)
    ? JSON.parse(readFileSync(contentTaxPath, "utf8"))
    : { items: [], version: 1 };
  const refCatalog = existsSync(frontendRefCatalog)
    ? JSON.parse(readFileSync(frontendRefCatalog, "utf8"))
    : { series: [], genres: [], tags: [] };
  const chikariNovelsData = existsSync(chikariNovelsPath)
    ? JSON.parse(readFileSync(chikariNovelsPath, "utf8"))
    : { books: [], details: {} };
  const readersData = existsSync(readersJsonPath)
    ? JSON.parse(readFileSync(readersJsonPath, "utf8"))
    : {};
  const readerRefData = existsSync(readerRefPath)
    ? JSON.parse(readFileSync(readerRefPath, "utf8"))
    : null;

  return {
    contentTax,
    refCatalog,
    chikariNovelsData,
    readersData,
    readerRefData,
  };
}

export function slugifyTag(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}

function normalizeNovelTags(
  rawTags: unknown,
): Array<{ slug: string; name: string }> {
  if (!Array.isArray(rawTags)) return [];
  const result: Array<{ slug: string; name: string }> = [];
  const seen = new Set<string>();
  for (const t of rawTags) {
    const rawName =
      typeof t === "string"
        ? t
        : typeof (t as any)?.name === "string"
          ? (t as any).name
          : typeof (t as any)?.slug === "string"
            ? (t as any).slug
            : "";
    const rawSlug =
      typeof t === "string"
        ? t
        : typeof (t as any)?.slug === "string"
          ? (t as any).slug
          : rawName;
    const slug = slugifyTag(rawSlug);
    const name = rawName.trim();
    if (!slug || !name || seen.has(slug)) continue;
    seen.add(slug);
    result.push({ slug, name });
  }
  return result;
}

export async function buildNovelInventory(): Promise<{
  novels: Map<string, NovelInventoryItem>;
  taxonomies: Map<string, { kind: string; slug: string; name: string }>;
  authors: Map<string, { slug: string; name: string }>;
}> {
  const sources = loadNovelSourceData();
  const taxonomies = new Map<
    string,
    { kind: string; slug: string; name: string }
  >();

  // 1. Taxonomies from backend content
  for (const item of sources.contentTax.items || []) {
    taxonomies.set(`${item.kind}:${item.slug}`, item);
  }

  // 2. Taxonomies from reference catalog
  for (const g of sources.refCatalog.genres || []) {
    taxonomies.set(`genre:${g.slug}`, {
      kind: "genre",
      slug: g.slug,
      name: g.name,
    });
  }
  for (const t of sources.refCatalog.tags || []) {
    const slug = slugifyTag(t.slug || t.name || "");
    if (slug && t.name) {
      taxonomies.set(`tag:${slug}`, { kind: "tag", slug, name: t.name });
    }
  }

  // 3. Taxonomies from chikari details
  for (const d of Object.values(sources.chikariNovelsData.details || {})) {
    for (const g of (d as any).genres || []) {
      taxonomies.set(`genre:${g.slug}`, {
        kind: "genre",
        slug: g.slug,
        name: g.name,
      });
    }
    for (const t of normalizeNovelTags((d as any).tags)) {
      taxonomies.set(`tag:${t.slug}`, { kind: "tag", slug: t.slug, name: t.name });
    }
  }

  // 4. Authors: ONLY AUTHORS OF RETAINED NOVEL SOURCE CONTENT (NO COMIC AUTHORS)
  const authors = new Map<string, { slug: string; name: string }>();

  // 5. Discover ALL unique novels (STRICTLY NO COMICS)
  const novels = new Map<string, NovelInventoryItem>();

  // From chikari-novels.json
  for (const b of sources.chikariNovelsData.books || []) {
    if (b.medium && b.medium !== "novel") continue;
    const detail = sources.chikariNovelsData.details[`novel:${b.slug}`] || {};
    const bookAuthors = detail.authors || [];
    let primaryAuthorSlug = "novelverse-editorial";
    if (bookAuthors.length > 0 && bookAuthors[0].slug) {
      primaryAuthorSlug = bookAuthors[0].slug;
    }
    if (!authors.has(primaryAuthorSlug)) {
      authors.set(primaryAuthorSlug, {
        slug: primaryAuthorSlug,
        name: bookAuthors[0]?.name || (primaryAuthorSlug === "novelverse-editorial" ? "NovelVerse Editorial" : primaryAuthorSlug),
      });
    }

    const itemGenres = (detail.genres || []).map((g: any) => ({
      slug: g.slug,
      name: g.name || g.slug,
    }));
    const itemTags = normalizeNovelTags(detail.tags);

    // Find actual chapters with non-empty text bodies
    const chaptersWithBody: NovelChapterPayload[] = [];
    const totalSourceChapters = detail.chapters ? detail.chapters.length : 0;

    if (detail.chapters) {
      for (const ch of detail.chapters) {
        const rKey = `novel:${b.slug}:${ch.number}`;
        const rEntry = sources.readersData[rKey];
        if (
          rEntry &&
          Array.isArray(rEntry.paragraphs) &&
          rEntry.paragraphs.length > 0
        ) {
          const body = rEntry.paragraphs.join("\n\n").trim();
          if (body.length > 0) {
            chaptersWithBody.push({
              number: Number(ch.number),
              title: ch.title || rEntry.title || `Chapter ${ch.number}`,
              body,
              paragraphsCount: rEntry.paragraphs.length,
              characterCount: body.length,
            });
          }
        }
      }
    }

    const coverPath =
      (b.image || "").replace(/^\//, "") || `assets/chikari-novels/${b.id || b.slug}.webp`;
    const coverMetadata = await extractRealAssetMetadata(coverPath);

    novels.set(b.slug, {
      slug: b.slug,
      title: b.title || b.slug,
      primaryAuthorSlug,
      synopsis:
        detail.description || b.description || b.title || "No synopsis available.",
      status: ["completed", "releasing", "hiatus"].includes(
        b.status?.toLowerCase(),
      )
        ? b.status.toLowerCase()
        : "releasing",
      type: "Novel",
      coverPath,
      rawSource: b,
      totalSourceChapters,
      chaptersWithBody,
      genres: itemGenres,
      tags: itemTags,
      coverMetadata,
    });
  }

  // From catalog.json (novel series only)
  for (const s of (sources.refCatalog.series || []).filter(
    (x: any) => x.medium === "novel",
  )) {
    if (!novels.has(s.slug)) {
      const chaptersWithBody: NovelChapterPayload[] = [];
      let totalSourceChapters = s.chapters || s.latestChapter || 0;

      if (
        sources.readerRefData &&
        sources.readerRefData.slug === s.slug &&
        Array.isArray(sources.readerRefData.paragraphs) &&
        sources.readerRefData.paragraphs.length > 0
      ) {
        const body = sources.readerRefData.paragraphs.join("\n\n").trim();
        const chNumber = sources.readerRefData.latest || 801;
        const matchingCh = (sources.readerRefData.chapters || []).find(
          (c: any) => c.number === chNumber,
        );
        chaptersWithBody.push({
          number: chNumber,
          title: matchingCh?.title || `Chapter ${chNumber}`,
          body,
          paragraphsCount: sources.readerRefData.paragraphs.length,
          characterCount: body.length,
        });
        if (sources.readerRefData.chapters) {
          totalSourceChapters = sources.readerRefData.chapters.length;
        }
      }

      let authorSlug = "novelverse-editorial";
      let authorName = "NovelVerse Editorial";
      if (s.author) {
        authorSlug =
          typeof s.author === "string"
            ? s.author.toLowerCase().replace(/[^a-z0-9]+/g, "-")
            : s.author.slug;
        authorName = typeof s.author === "string" ? s.author : s.author.name;
      }
      if (!authors.has(authorSlug)) {
        authors.set(authorSlug, { slug: authorSlug, name: authorName });
      }

      const coverPath =
        (s.image || "").replace(/^\//, "") || `assets/public/novels-${s.id}-cover_400.webp`;
      const coverMetadata = await extractRealAssetMetadata(coverPath);

      const itemTags = normalizeNovelTags(s.tags);
      for (const t of itemTags) {
        taxonomies.set(`tag:${t.slug}`, { kind: "tag", slug: t.slug, name: t.name });
      }

      novels.set(s.slug, {
        slug: s.slug,
        title: s.title || s.slug,
        primaryAuthorSlug: authorSlug,
        synopsis: s.description || s.title || "No synopsis available.",
        status: ["completed", "releasing", "hiatus"].includes(
          s.status?.toLowerCase(),
        )
          ? s.status.toLowerCase()
          : "releasing",
        type: "Novel",
        coverPath,
        rawSource: s,
        totalSourceChapters,
        chaptersWithBody,
        genres: (s.genres || []).map((g: any) => ({
          slug: typeof g === "string" ? g : g.slug,
          name: typeof g === "string" ? g : g.name || g.slug,
        })),
        tags: itemTags,
        coverMetadata,
      });
    }
  }

  return {
    novels,
    taxonomies,
    authors,
  };
}

export async function runDryRun(): Promise<DryRunReport> {
  const inv = await buildNovelInventory();

  let withBodies = 0;
  let withoutBodies = 0;
  let totalRealChapters = 0;
  let missingSynopsisCount = 0;
  let filesFoundOnDisk = 0;
  let missingFiles = 0;

  const novelItems: DryRunReport["novels"]["items"] = [];

  for (const n of inv.novels.values()) {
    if (n.chaptersWithBody.length > 0) {
      withBodies++;
      totalRealChapters += n.chaptersWithBody.length;
    } else {
      withoutBodies++;
    }
    if (!n.synopsis || n.synopsis === "No synopsis available.") {
      missingSynopsisCount++;
    }
    if (n.coverMetadata.exists) {
      filesFoundOnDisk++;
    } else {
      missingFiles++;
    }

    const views =
      typeof n.rawSource?.viewCount === "number"
        ? n.rawSource.viewCount
        : typeof n.rawSource?.views === "number"
          ? n.rawSource.views
          : 0;
    const bookmarks =
      typeof n.rawSource?.bookmarkCount === "number"
        ? n.rawSource.bookmarkCount
        : 0;
    const ratingsCount =
      typeof n.rawSource?.ratingCount === "number"
        ? n.rawSource.ratingCount
        : 0;
    const rating =
      typeof n.rawSource?.rating === "number" ? Number(n.rawSource.rating) : 0;

    novelItems.push({
      slug: n.slug,
      title: n.title,
      author: n.primaryAuthorSlug,
      coverFoundOnDisk: n.coverMetadata.exists,
      coverMime: n.coverMetadata.mime,
      coverWidth: n.coverMetadata.width,
      coverHeight: n.coverMetadata.height,
      coverBytes: n.coverMetadata.sizeBytes,
      totalSourceCatalogChapters: n.totalSourceChapters,
      actualBodyChaptersCount: n.chaptersWithBody.length,
      provenCounters: {
        views,
        bookmarks,
        ratingsCount,
        rating,
      },
      chapters: n.chaptersWithBody.map((c) => ({
        number: c.number,
        title: c.title,
        paragraphs: c.paragraphsCount,
        chars: c.characterCount,
      })),
    });
  }

  const genresCount = [...inv.taxonomies.values()].filter(
    (t) => t.kind === "genre",
  ).length;
  const tagsCount = [...inv.taxonomies.values()].filter(
    (t) => t.kind === "tag",
  ).length;

  return {
    timestamp: new Date().toISOString(),
    mode: "dry-run",
    guards: {
      enforcedHost: "127.0.0.1 or localhost",
      enforcedPort: "54511",
      allowedDatabases: ["wire_public_20261117", "wire_public_20261117_test"],
      hardcodedFallbackAllowed: false,
    },
    novels: {
      totalDiscovered: inv.novels.size,
      withActualChapterBodies: withBodies,
      metadataOnlyWithoutBodies: withoutBodies,
      totalRealChapters,
      missingSynopsisCount,
      items: novelItems,
    },
    mediaAssets: {
      totalAssets: inv.novels.size,
      filesFoundOnDisk,
      missingFiles,
      stage:
        "ready (local asset bridge: verified offline disk assets marked ready with 'local:' prefix; 0 fake S3 objects)",
      verifiedReadyCount: filesFoundOnDisk,
    },
    taxonomies: {
      genresCount,
      tagsCount,
    },
    authors: {
      totalNovelAuthors: inv.authors.size,
    },
  };
}

// Resolution helpers for ID collision reuse on conflicts:
// ABORT / SKIP CONFLICT UNLESS DETERMINISTIC SEED IDENTITY / PROVEN OWNERSHIP!
export async function resolveOrCreateTaxonomy(
  client: any,
  taxData: {
    deterministicId: string;
    kind: string;
    slug: string;
    name: string;
  },
): Promise<{ taxonomyId: string | null; created: boolean; adopted: boolean }> {
  const insertRes = await client.query(
    `INSERT INTO taxonomies (id, kind, slug, name, minimum_content_rating, version)
     VALUES ($1, $2, $3, $4, 'safe', 1)
     ON CONFLICT (kind, slug) DO NOTHING
     RETURNING id`,
    [taxData.deterministicId, taxData.kind, taxData.slug, taxData.name],
  );
  if (insertRes.rows.length > 0) {
    return { taxonomyId: insertRes.rows[0].id, created: true, adopted: true };
  }
  const existing = await client.query(
    `SELECT id FROM taxonomies WHERE kind = $1 AND slug = $2`,
    [taxData.kind, taxData.slug],
  );
  if (!existing.rows.length) {
    return { taxonomyId: null, created: false, adopted: false };
  }
  return { taxonomyId: existing.rows[0].id, created: false, adopted: true };
}

export async function resolveOrCreateUser(
  client: any,
  userData: {
    deterministicId: string;
    username: string;
    email: string;
    displayName: string;
    penName?: string;
    role: "member" | "admin";
  },
): Promise<{ userId: string | null; created: boolean; adopted: boolean }> {
  // Check if username_key or deterministic id already exists
  const existing = await client.query(
    `SELECT id, role, status FROM users WHERE username_key = $1 OR id = $2`,
    [userData.username.toLowerCase(), userData.deterministicId],
  );
  if (existing.rows.length > 0) {
    const existingId = existing.rows[0].id;
    // ABORT / SKIP UNLESS DETERMINISTIC SEED IDENTITY! DO NOT ADOPT UNRELATED ACCOUNTS!
    if (existingId !== userData.deterministicId) {
      return { userId: null, created: false, adopted: false };
    }
    return { userId: existingId, created: false, adopted: true };
  }

  const insertRes = await client.query(
    `INSERT INTO users (
       id, username, username_key, email, email_key, display_name, pen_name,
       role, status, identity_state, credential_state, email_verified,
       credential_generation, version, created_at, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())
     ON CONFLICT (username_key) DO NOTHING
     RETURNING id`,
    [
      userData.deterministicId,
      userData.username,
      userData.username.toLowerCase(),
      userData.email,
      userData.email.toLowerCase(),
      userData.displayName,
      userData.penName || userData.displayName,
      userData.role,
    ],
  );
  if (insertRes.rows.length > 0) {
    return { userId: insertRes.rows[0].id, created: true, adopted: true };
  }
  return { userId: null, created: false, adopted: false };
}

export async function resolveOrCreateAuthor(
  client: any,
  authorData: {
    deterministicId: string;
    slug: string;
    name: string;
    userId: string;
  },
): Promise<{ authorId: string | null; created: boolean; adopted: boolean }> {
  const existing = await client.query(
    `SELECT id, user_id FROM authors WHERE slug = $1`,
    [authorData.slug],
  );
  if (existing.rows.length > 0) {
    const existingRow = existing.rows[0];
    if (
      existingRow.id !== authorData.deterministicId ||
      (existingRow.user_id !== null && existingRow.user_id !== authorData.userId)
    ) {
      return { authorId: null, created: false, adopted: false };
    }
    return { authorId: existingRow.id, created: false, adopted: true };
  }

  const insertRes = await client.query(
    `INSERT INTO authors (id, slug, name, bio, user_id, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
     ON CONFLICT (slug) DO NOTHING
     RETURNING id`,
    [
      authorData.deterministicId,
      authorData.slug,
      authorData.name,
      `Author ${authorData.name}`,
      authorData.userId,
    ],
  );
  if (insertRes.rows.length > 0) {
    return { authorId: insertRes.rows[0].id, created: true, adopted: true };
  }
  return { authorId: null, created: false, adopted: false };
}

export async function resolveOrCreateMediaAsset(
  client: any,
  assetData: {
    deterministicId: string;
    ownerId: string;
    sourceKey: string;
    declaredMime: string;
    declaredSize: number;
    checksum: string;
    width: number | null;
    height: number | null;
    mime: string | null;
    sizeBytes: number | null;
    isReady?: boolean;
    verifiedObjectKey?: string | null;
    sourceVersionId?: string | null;
  },
): Promise<{ assetId: string | null; created: boolean; adopted: boolean }> {
  // 1. Select deterministic ID explicitly (avoid OR which can return two rows on key/id divergence)
  const existingById = await client.query(
    `SELECT id, owner_id, purpose, state, checksum, source_key FROM media_assets WHERE id = $1`,
    [assetData.deterministicId],
  );
  if (existingById.rows.length > 0) {
    const row = existingById.rows[0];
    // Reject collision if owner or purpose doesn't match deterministic identity
    if (row.owner_id !== assetData.ownerId || row.purpose !== "cover") {
      return { assetId: null, created: false, adopted: false };
    }
    // Preserve pre-existing rows: avoid reviving rejected/deleted media via seed
    if (row.state !== "ready") {
      return { assetId: null, created: false, adopted: false };
    }
    // Prefer exact reuse: match source_key and checksum
    if (
      row.source_key === assetData.sourceKey &&
      row.checksum === assetData.checksum
    ) {
      return { assetId: row.id, created: false, adopted: true };
    }
    // Divergent source_key or checksum on existing row: do NOT mutate or revive; skip safely
    return { assetId: null, created: false, adopted: false };
  }

  // 2. Deterministic ID does not exist. Check if source_key collides with an unrelated existing media row
  const existingByKey = await client.query(
    `SELECT id FROM media_assets WHERE source_key = $1`,
    [assetData.sourceKey],
  );
  if (existingByKey.rows.length > 0) {
    // Unrelated key collision: skip adoption to protect existing media asset
    return { assetId: null, created: false, adopted: false };
  }

  // 3. Fresh insertion when neither deterministic ID nor source_key exists
  const state = assetData.isReady ? "ready" : "pending";
  const sourceVersionId = assetData.isReady
    ? assetData.sourceVersionId !== undefined
      ? assetData.sourceVersionId
      : "local-dev"
    : null;
  const verifiedObjectKey = assetData.isReady
    ? assetData.verifiedObjectKey || assetData.sourceKey
    : null;
  const readyAt = assetData.isReady ? new Date() : null;

  const insertRes = await client.query(
    `INSERT INTO media_assets (
       id, owner_id, purpose, source_key, declared_mime, declared_size,
       state, source_version_id, verified_object_key, checksum, width, height, mime, size_bytes,
       created_at, ready_at
     )
     VALUES ($1, $2, 'cover', $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), $14)
     ON CONFLICT (id) DO NOTHING
     RETURNING id`,
    [
      assetData.deterministicId,
      assetData.ownerId,
      assetData.sourceKey,
      assetData.declaredMime,
      assetData.declaredSize,
      state,
      sourceVersionId,
      verifiedObjectKey,
      assetData.checksum,
      assetData.width,
      assetData.height,
      assetData.mime,
      assetData.sizeBytes,
      readyAt,
    ],
  );
  if (insertRes.rows.length > 0) {
    return { assetId: insertRes.rows[0].id, created: true, adopted: true };
  }
  return { assetId: null, created: false, adopted: false };
}

export async function resolveOrCreateWork(
  client: any,
  workData: {
    deterministicId: string;
    slug: string;
    ownerId: string;
    coverId: string;
    title: string;
    titleKey: string;
    synopsis: string;
    status: string;
    chapterCount: number;
  },
): Promise<{ workId: string | null; created: boolean; adopted: boolean }> {
  // Check if work already exists
  const existing = await client.query(
    `SELECT id, owner_id FROM works WHERE slug = $1`,
    [workData.slug],
  );
  if (existing.rows.length > 0) {
    const existingRow = existing.rows[0];
    // DO NOT ATTACH CHAPTERS/AUTHORS TO EXISTING UNRELATED WORK!
    // Reject deterministicId mismatch OR owner mismatch to protect transferred ownership!
    if (
      existingRow.id !== workData.deterministicId ||
      existingRow.owner_id !== workData.ownerId
    ) {
      return { workId: null, created: false, adopted: false };
    }
    return { workId: existingRow.id, created: false, adopted: true };
  }

  const insertRes = await client.query(
    `INSERT INTO works (
       id, owner_id, cover_id, slug, title, title_key, synopsis,
       medium, type, status, visibility, creation_complete, locked,
       version, chapter_count, published_chapter_count, release_year,
       first_published_at, declared_content_rating, effective_content_rating,
       created_at, updated_at
     )
     VALUES (
       $1, $2, $3, $4, $5, $6, $7,
       'novel', 'Novel', $8, 'public', true, false,
       1, $9, $9, 2026,
       NOW(), 'safe', 'safe',
       NOW(), NOW()
     )
     ON CONFLICT (slug) DO NOTHING
     RETURNING id`,
    [
      workData.deterministicId,
      workData.ownerId,
      workData.coverId,
      workData.slug,
      workData.title,
      workData.titleKey,
      workData.synopsis,
      workData.status,
      workData.chapterCount,
    ],
  );
  if (insertRes.rows.length > 0) {
    return { workId: insertRes.rows[0].id, created: true, adopted: true };
  }
  return { workId: null, created: false, adopted: false };
}

export async function runDevSeed(
  databaseUrl: string,
  options: {
    client?: any;
    noCommit?: boolean;
    inventory?: Awaited<ReturnType<typeof buildNovelInventory>>;
    devCoversDir?: string;
    allowTempDir?: boolean;
    sampleChaptersPerWork?: number;
    enableAuthorAccess?: boolean;
    authorPassword?: string;
    seedAdmin?: boolean;
    adminPassword?: string;
    cloudS3?: {
      bucket: string;
      region: string;
      s3Client?: Pick<S3Client, "send">;
    };
  } = {},
): Promise<SeedReport> {
  const inv = options.inventory || (await buildNovelInventory());
  let client: any;
  let pool: Pool | undefined;
  const ownsConnection = !options.client;
  const isCloudS3 = Boolean(options.cloudS3);
  const ownsS3Client = isCloudS3 && !options.cloudS3?.s3Client;
  const s3Client = options.cloudS3
    ? options.cloudS3.s3Client ||
      new S3Client({ region: options.cloudS3.region, maxAttempts: 3 })
    : undefined;

  if (ownsConnection) {
    if (isCloudS3) {
      assertPostgresUrl(databaseUrl);
    } else {
      assertSafeDatabaseUrl(databaseUrl);
    }
    pool = new Pool({ connectionString: databaseUrl });
    client = await pool.connect();
  } else {
    client = options.client;
  }

  try {
    if (ownsConnection) {
      await client.query("BEGIN");
    }

    // 1. Taxonomies (Genres and Tags with ID resolution)
    let genreCount = 0;
    let tagCount = 0;
    let taxonomiesInserted = 0;
    let taxonomiesReused = 0;
    let taxonomiesSkipped = 0;
    const resolvedTaxonomyIds = new Map<string, string>();

    for (const item of inv.taxonomies.values()) {
      const taxRes = await resolveOrCreateTaxonomy(client, {
        deterministicId: deterministicId("taxonomy", `${item.kind}:${item.slug}`),
        kind: item.kind,
        slug: item.slug.slice(0, 80),
        name: item.name.slice(0, 100),
      });
      if (taxRes.created) {
        taxonomiesInserted++;
      } else if (taxRes.adopted) {
        taxonomiesReused++;
      } else {
        taxonomiesSkipped++;
      }
      if (taxRes.taxonomyId) {
        resolvedTaxonomyIds.set(`${item.kind}:${item.slug}`, taxRes.taxonomyId);
        if (item.kind === "genre") genreCount++;
        else if (item.kind === "tag") tagCount++;
      }
    }

    // 2. Authors and Author Users (Preserving existing user accounts with deterministic identity check)
    // Note: Imported catalog authors are non-login attribution identities.
    // Do NOT fabricate author_access grants or author_acceptances timestamps!
    const usedUsernames = new Set<string>();
    const resolvedUserIds = new Map<string, string>();
    const resolvedAuthorIds = new Map<string, string>();
    let usersInserted = 0;
    let usersReused = 0;
    let usersSkipped = 0;
    let authorsInserted = 0;
    let authorsReused = 0;
    let authorsSkipped = 0;

    const enableAuthors = Boolean(options.enableAuthorAccess);
    const authorPassword = options.authorPassword?.trim();
    if (enableAuthors) {
      await ensureDevAuthorTerms(client);
    }
    if (options.seedAdmin) {
      const adminPassword = isCloudS3
        ? options.adminPassword
        : options.adminPassword || authorPassword || "123456";
      if (!adminPassword || (isCloudS3 && adminPassword.length < 8)) {
        throw new Error(
          "SEED_ADMIN_PASSWORD (length >= 8) is required in --cloud-s3 mode.",
        );
      }
      await ensureDevAdminUser(client, adminPassword);
    }

    for (const a of inv.authors.values()) {
      let username = sanitizeUsername(a.slug);
      let suffix = 1;
      while (usedUsernames.has(username.toLowerCase())) {
        username = sanitizeUsername(a.slug, String(suffix++));
      }
      usedUsernames.add(username.toLowerCase());

      const userRes = await resolveOrCreateUser(client, {
        deterministicId: deterministicId("user", `author:${a.slug}`),
        username,
        email: `${username.toLowerCase()}@author.novelverse.local`.slice(0, 254),
        displayName: a.name.slice(0, 100),
        penName: a.name.slice(0, 100),
        role: "member",
      });

      if (userRes.created) {
        usersInserted++;
      } else if (userRes.adopted) {
        usersReused++;
      } else {
        usersSkipped++;
        continue;
      }

      if (!userRes.userId) {
        usersSkipped++;
        continue;
      }

      if (enableAuthors) {
        await grantDevAuthorAccess(client, userRes.userId);
      }
      if (authorPassword) {
        await ensureDevUserPassword(client, userRes.userId, authorPassword);
      }

      resolvedUserIds.set(`author:${a.slug}`, userRes.userId);

      const authorRes = await resolveOrCreateAuthor(client, {
        deterministicId: deterministicId("author", a.slug),
        slug: a.slug.slice(0, 160),
        name: a.name.slice(0, 100),
        userId: userRes.userId,
      });
      if (authorRes.created) {
        authorsInserted++;
      } else if (authorRes.adopted) {
        authorsReused++;
      } else {
        authorsSkipped++;
      }
      if (authorRes.authorId) {
        resolvedAuthorIds.set(a.slug, authorRes.authorId);
      }
    }

    // 3. Works (STRICTLY NOVEL ONLY) & Covers (Derived from actual source assets, collision-safe)
    const resolvedWorkIds = new Map<string, string>();
    let totalRealChapters = 0;
    let novelsWithRealBodies = 0;
    let metadataOnlyNovels = 0;
    let filesFoundOnDisk = 0;
    let missingFiles = 0;
    let skippedCollisions = 0;
    let mediaInserted = 0;
    let mediaReused = 0;
    let mediaSkipped = 0;
    let worksInserted = 0;
    let worksReused = 0;
    let worksSkipped = 0;
    let chaptersInserted = 0;
    let chaptersReused = 0;

    for (const novel of inv.novels.values()) {
      const primaryAuthorUserId = resolvedUserIds.get(`author:${novel.primaryAuthorSlug}`);
      if (!primaryAuthorUserId) {
        // Author was an unadopted collision or missing: skip work to preserve ownership
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      const meta = novel.coverMetadata;
      if (
        !meta.exists ||
        !meta.resolvedDiskPath ||
        !meta.sizeBytes ||
        !meta.checksum ||
        !meta.width ||
        !meta.height
      ) {
        // Missing files: report/skip import rather than pending zero-size rows that reconciliation retries!
        missingFiles++;
        mediaSkipped++;
        worksSkipped++;
        skippedCollisions++;
        continue;
      }
      filesFoundOnDisk++;

      // Genuinely compliant derived cover via installed sharp (explicit dev-only output and verified delivery)
      const compliantCover = await prepareDevCompliantCover(
        novel.slug,
        meta.resolvedDiskPath,
        meta.mime || "image/jpeg",
        meta.width,
        meta.height,
        {
          devCoversDir:
            options.devCoversDir ??
            (isCloudS3
              ? resolve(tmpdir(), "novelverse-cloud-covers")
              : undefined),
          allowTempDir: options.allowTempDir ?? isCloudS3,
        },
      );

      if (!compliantCover) {
        missingFiles++;
        mediaSkipped++;
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      const coverAssetId = deterministicId("cover", `novel:${novel.slug}`);
      let assetSourceKey = compliantCover.sourceKey;
      let assetVerifiedKey = compliantCover.sourceKey;
      let assetSourceVersionId: string | null = "local-dev";

      if (options.cloudS3 && s3Client) {
        const s3Key = verifiedS3Key(
          coverAssetId,
          compliantCover.checksum,
          compliantCover.mime,
        );
        await uploadVerifiedCoverToS3(
          s3Client,
          options.cloudS3.bucket,
          s3Key,
          compliantCover.diskPath,
          compliantCover.mime,
        );
        assetSourceKey = s3Key;
        assetVerifiedKey = s3Key;
        assetSourceVersionId = "cloud-seed";
      }

      const mediaRes = await resolveOrCreateMediaAsset(client, {
        deterministicId: coverAssetId,
        ownerId: primaryAuthorUserId,
        sourceKey: assetSourceKey,
        declaredMime: compliantCover.mime,
        declaredSize: compliantCover.sizeBytes,
        checksum: compliantCover.checksum,
        width: compliantCover.width,
        height: compliantCover.height,
        mime: compliantCover.mime,
        sizeBytes: compliantCover.sizeBytes,
        isReady: true,
        verifiedObjectKey: assetVerifiedKey,
        sourceVersionId: assetSourceVersionId,
      });

      if (mediaRes.created) {
        mediaInserted++;
      } else if (mediaRes.adopted) {
        mediaReused++;
      } else {
        mediaSkipped++;
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      if (!mediaRes.assetId) {
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      const realChapterCount = novel.chaptersWithBody.length;
      if (realChapterCount > 0) {
        novelsWithRealBodies++;
      } else {
        metadataOnlyNovels++;
      }

      // Work insertion with resolved IDs and real chapter count
      const workRes = await resolveOrCreateWork(client, {
        deterministicId: deterministicId("work", `novel:${novel.slug}`),
        slug: novel.slug.slice(0, 180),
        ownerId: primaryAuthorUserId,
        coverId: mediaRes.assetId,
        title: novel.title.slice(0, 100),
        titleKey: novel.title.slice(0, 100).toLowerCase().trim(),
        synopsis: novel.synopsis.slice(0, 500),
        status: novel.status,
        chapterCount: realChapterCount,
      });

      if (workRes.created) {
        worksInserted++;
      } else if (workRes.adopted) {
        worksReused++;
      } else {
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      if (!workRes.workId) {
        worksSkipped++;
        skippedCollisions++;
        continue;
      }

      resolvedWorkIds.set(`novel:${novel.slug}`, workRes.workId);

      // Media Reference using resolved workId and coverId
      await client.query(
        `INSERT INTO media_references (work_id, asset_id)
         VALUES ($1, $2)
         ON CONFLICT (work_id, asset_id) DO NOTHING`,
        [workRes.workId, mediaRes.assetId],
      );

      // WorkAuthor linkage using resolved IDs
      const authorId = resolvedAuthorIds.get(novel.primaryAuthorSlug);
      if (authorId) {
        await client.query(
          `INSERT INTO work_authors (work_id, author_id, role, created_at)
           VALUES ($1, $2, 'author', NOW())
           ON CONFLICT (work_id, author_id, role) DO NOTHING`,
          [workRes.workId, authorId],
        );
      }

      // WorkTaxonomies using resolved IDs (genres and tags)
      const taxonomyKeys = [
        ...novel.genres.map((g) => `genre:${g.slug}`),
        ...novel.tags.map((t) => `tag:${t.slug}`),
      ];
      for (const taxKey of taxonomyKeys) {
        const taxId = resolvedTaxonomyIds.get(taxKey);
        if (taxId) {
          await client.query(
            `INSERT INTO work_taxonomies (work_id, taxonomy_id)
             VALUES ($1, $2)
             ON CONFLICT (work_id, taxonomy_id) DO NOTHING`,
            [workRes.workId, taxId],
          );
        }
      }

      // PublicWorkMetrics: REAL PROVEN COUNTERS ONLY, ELSE 0! NO INVENTED COUNTERS!
      const rawViews =
        typeof novel.rawSource?.viewCount === "number"
          ? novel.rawSource.viewCount
          : typeof novel.rawSource?.views === "number"
            ? novel.rawSource.views
            : 0;
      const rawBookmarks =
        typeof novel.rawSource?.bookmarkCount === "number"
          ? novel.rawSource.bookmarkCount
          : 0;
      const rawRatingCount =
        typeof novel.rawSource?.ratingCount === "number"
          ? novel.rawSource.ratingCount
          : 0;
      const rawRating =
        typeof novel.rawSource?.rating === "number"
          ? Number(novel.rawSource.rating)
          : 0;
      const ratingSumTenths = BigInt(
        Math.round(rawRating * 10 * rawRatingCount),
      );

      await client.query(
        `INSERT INTO public_work_metrics (
           work_id, view_count, bookmark_count, rating_sum_tenths, rating_count,
           rating_dirty_generation, rating_published_generation, rating_as_of
         )
         VALUES ($1, $2, $3, $4, $5, 1, 1, NOW())
         ON CONFLICT (work_id) DO NOTHING`,
        [
          workRes.workId,
          BigInt(rawViews).toString(),
          BigInt(rawBookmarks).toString(),
          ratingSumTenths.toString(),
          BigInt(rawRatingCount).toString(),
        ],
      );

      // 4. Chapters & Revisions: ONLY SEED REAL PROVEN BODIES! ZERO FABRICATION!
      for (const ch of novel.chaptersWithBody) {
        const chapterId = deterministicId(
          "chapter",
          `${workRes.workId}:${ch.number}`,
        );
        const revisionId = deterministicId(
          "revision",
          `${workRes.workId}:${ch.number}`,
        );
        const chTitle = ch.title.slice(0, 100);
        const titleKey = chTitle.toLowerCase().trim().slice(0, 300);

        const contentObj = { kind: "text", body: ch.body };

        const chapterNum = BigInt(Math.floor(ch.number)).toString();
        const existingChapter = await client.query(
          `SELECT id FROM chapters WHERE work_id = $1 AND number = $2`,
          [workRes.workId, chapterNum],
        );

        if (existingChapter.rows.length > 0) {
          chaptersReused++;
        } else {
          const existingRev = await client.query(
            `SELECT id FROM chapter_revisions WHERE chapter_id = $1 AND sequence = 1`,
            [chapterId],
          );
          if (existingRev.rows.length === 0) {
            await client.query(
              `INSERT INTO chapter_revisions (
                 id, chapter_id, sequence, title, title_key, content, source_mode, policy_version, created_at
               )
               VALUES ($1, $2, 1, $3, $4, $5, 'text', 1, NOW())`,
              [
                revisionId,
                chapterId,
                chTitle,
                titleKey,
                JSON.stringify(contentObj),
              ],
            );
          }

          await client.query(
            `INSERT INTO chapters (
               id, work_id, number, version, draft_revision_id, published_revision_id, scheduled_revision_id,
               published_at, created_at, updated_at
             )
             VALUES ($1, $2, $3, 1, $4, $4, NULL, NOW(), NOW(), NOW())`,
            [
              chapterId,
              workRes.workId,
              chapterNum,
              revisionId,
            ],
          );
          chaptersInserted++;
        }

        totalRealChapters++;
      }

      if ((options.sampleChaptersPerWork ?? 0) > 0) {
        const added = await fillSampleChaptersForWork(
          client,
          { id: workRes.workId, title: novel.title, synopsis: novel.synopsis },
          options.sampleChaptersPerWork!,
        );
        chaptersInserted += added;
      }
    }

    // 5. Rankings Coverage from Actual Database Migration State (No Fabricated Coverage or Buckets)
    let actualCoverageDate: string | null = null;
    try {
      const coverageRes = await client.query(
        `SELECT metric, full_from FROM ranking_metric_coverage WHERE metric = 'work_daily_views'`,
      );
      if (coverageRes.rows.length > 0 && coverageRes.rows[0].full_from) {
        actualCoverageDate =
          coverageRes.rows[0].full_from instanceof Date
            ? coverageRes.rows[0].full_from.toISOString().slice(0, 10)
            : String(coverageRes.rows[0].full_from).slice(0, 10);
      }
    } catch {
      actualCoverageDate = null;
    }

    // Canonical model mapping in memory (returned to caller; never written before COMMIT or during noCommit)
    const mapping: Record<
      string,
      { workId: string; serverSlug: string; medium: string; title: string }
    > = {};
    for (const novel of inv.novels.values()) {
      const key = `novel:${novel.slug}`;
      const resolvedId = resolvedWorkIds.get(key);
      if (resolvedId) {
        mapping[key] = {
          workId: resolvedId,
          serverSlug: novel.slug,
          medium: "novel",
          title: novel.title,
        };
      }
    }

    if (ownsConnection && !options.noCommit) {
      await client.query("COMMIT");
    }

    const totalWorksImported = worksInserted + worksReused;
    return {
      taxonomies: {
        total: taxonomiesInserted + taxonomiesReused,
        inserted: taxonomiesInserted,
        reused: taxonomiesReused,
        genres: genreCount,
        tags: tagCount,
      },
      users: {
        total: usersInserted + usersReused,
        inserted: usersInserted,
        reused: usersReused,
        skipped: usersSkipped,
        authors: usersInserted + usersReused,
      },
      authors: {
        total: authorsInserted + authorsReused,
        inserted: authorsInserted,
        reused: authorsReused,
        skipped: authorsSkipped,
      },
      works: {
        total: totalWorksImported,
        novels: totalWorksImported,
        inserted: worksInserted,
        reused: worksReused,
        skipped: worksSkipped,
        withRealBodies: novelsWithRealBodies,
        metadataOnly: metadataOnlyNovels,
        skippedCollisions,
      },
      chapters: {
        total: chaptersInserted + chaptersReused,
        inserted: chaptersInserted,
        reused: chaptersReused,
        withRealBodies: totalRealChapters,
        emptyBodies: 0,
      },
      mediaAssets: {
        totalAssets: mediaInserted + mediaReused,
        inserted: mediaInserted,
        reused: mediaReused,
        skipped: mediaSkipped,
        filesFoundOnDisk,
        missingFiles,
        stagedPending: 0,
        verifiedReady: filesFoundOnDisk,
      },
      canonicalMapping: mapping,
      rankingsCoverage: { fullFrom: actualCoverageDate },
      dailyViews: { totalBuckets: 0 },
      dailyAchievements: { totalBuckets: 0 },
    };
  } catch (error) {
    if (ownsConnection) {
      await client.query("ROLLBACK");
    }
    throw error;
  } finally {
    if (ownsConnection && pool) {
      client.release();
      await pool.end();
    }
    if (ownsS3Client && s3Client && "destroy" in s3Client) {
      (s3Client as S3Client).destroy();
    }
  }
}

const SAMPLE_CHAPTER_SUBTITLES = [
  "The First Threshold",
  "Echoes Along the Road",
  "The Turning Tide",
  "Shadows in the Archive",
  "Lanterns Before Dawn",
  "A Quiet Ledger",
  "Crossing the Outer Gate",
  "Whispers at Dusk",
  "The Unbroken Seal",
  "Steps in the Mist",
  "A Measure of Resolve",
  "Signals from Afar",
  "Beneath the Watchtower",
  "Threads of Old Promises",
  "After the Rainfall",
  "A Shift in the Wind",
  "The Hidden Courtyard",
  "Marks on the Map",
  "Before the Winter Bell",
  "Beyond the Horizon",
];

function buildSampleChapterBody(
  workTitle: string,
  synopsis: string,
  chapterNumber: number,
  subtitle: string,
): string {
  const lead =
    chapterNumber === 1 && synopsis.trim()
      ? synopsis.trim()
      : `In chapter ${chapterNumber} of "${workTitle}" (${subtitle}), the journey pressed deeper into uncharted territory as new clues surfaced behind quiet streets and stone archways.`;
  const middle = `Careful observers noted how each small decision from earlier days now rippled outward into wider alliances and unexpected rivalries. Even a brief pause beside the lantern-lit terrace carried the weight of unfinished plans and closely guarded secrets.`;
  const closing = `By nightfall, the immediate trial had passed, yet another horizon was already taking shape ahead. With steadier resolve and sharper awareness of what lay in store, the next stage of "${workTitle}" stood ready to unfold.`;
  return [lead, middle, closing].join("\n\n");
}

async function fillSampleChaptersForWork(
  client: any,
  work: { id: string; title: string; synopsis: string },
  targetChapters: number,
): Promise<number> {
  const { rows: existingChapters } = await client.query(
    `SELECT number::text AS number FROM chapters WHERE work_id = $1`,
    [work.id],
  );
  const { rows: existingClaims } = await client.query(
    `SELECT title_key FROM chapter_title_claims WHERE work_id = $1`,
    [work.id],
  );

  const usedNumbers = new Set(existingChapters.map((r: any) => Number(r.number)));
  const usedTitles = new Set(existingClaims.map((r: any) => String(r.title_key)));
  const needed = Math.max(0, targetChapters - usedNumbers.size);
  if (needed === 0) return 0;

  const revIds: string[] = [];
  const chIds: string[] = [];
  const numbers: string[] = [];
  const titles: string[] = [];
  const titleKeys: string[] = [];
  const contents: string[] = [];

  let candidate = 1;
  while (chIds.length < needed && candidate <= 200) {
    if (usedNumbers.has(candidate)) {
      candidate++;
      continue;
    }
    const subtitle = SAMPLE_CHAPTER_SUBTITLES[(candidate - 1) % SAMPLE_CHAPTER_SUBTITLES.length];
    let chTitle = `Chapter ${candidate}: ${subtitle}`.slice(0, 100);
    let titleKey = chTitle.toLowerCase().trim().slice(0, 300);
    let suffix = 1;
    while (usedTitles.has(titleKey)) {
      chTitle = `Chapter ${candidate} (${suffix++}): ${subtitle}`.slice(0, 100);
      titleKey = chTitle.toLowerCase().trim().slice(0, 300);
    }
    usedNumbers.add(candidate);
    usedTitles.add(titleKey);

    chIds.push(deterministicId("sample-chapter", `${work.id}:${candidate}`));
    revIds.push(deterministicId("sample-revision", `${work.id}:${candidate}`));
    numbers.push(String(candidate));
    titles.push(chTitle);
    titleKeys.push(titleKey);
    contents.push(
      JSON.stringify({
        kind: "text",
        body: buildSampleChapterBody(work.title, work.synopsis, candidate, subtitle),
      }),
    );
    candidate++;
  }

  if (chIds.length === 0) return 0;

  await client.query(
    `INSERT INTO chapter_revisions (
       id, chapter_id, sequence, title, title_key, content, source_mode, policy_version, created_at
     )
     SELECT u.rev_id, u.ch_id, 1, u.title, u.title_key, u.content, 'text', 1, NOW()
     FROM UNNEST($1::uuid[], $2::uuid[], $3::varchar[], $4::varchar[], $5::jsonb[])
       AS u(rev_id, ch_id, title, title_key, content)`,
    [revIds, chIds, titles, titleKeys, contents],
  );

  await client.query(
    `INSERT INTO chapters (
       id, work_id, number, version, draft_revision_id, published_revision_id,
       scheduled_revision_id, published_at, created_at, updated_at
     )
     SELECT u.ch_id, $1::uuid, u.num, 1, u.rev_id, u.rev_id, NULL, NOW(), NOW(), NOW()
     FROM UNNEST($2::uuid[], $3::bigint[], $4::uuid[]) AS u(ch_id, num, rev_id)`,
    [work.id, chIds, numbers, revIds],
  );

  await client.query(
    `INSERT INTO chapter_title_claims (work_id, title_key, chapter_id)
     SELECT $1::uuid, u.title_key, u.ch_id
     FROM UNNEST($2::varchar[], $3::uuid[]) AS u(title_key, ch_id)`,
    [work.id, titleKeys, chIds],
  );

  await client.query(
    `UPDATE works
     SET chapter_count = $2,
         published_chapter_count = $2,
         first_published_at = COALESCE(first_published_at, NOW()),
         updated_at = NOW()
     WHERE id = $1`,
    [work.id, usedNumbers.size],
  );

  return chIds.length;
}

function hashDevPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((resolvePromise, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolvePromise(`scrypt-v1:${salt.toString("hex")}:${key.toString("hex")}`);
      },
    );
  });
}

async function ensureDevAuthorTerms(client: any): Promise<void> {
  const approvedPath = resolve(__dirname, "../content/author-terms.json");
  const proposedPath = resolve(__dirname, "../content/author-terms.proposed.json");
  const sourcePath = existsSync(approvedPath) ? approvedPath : proposedPath;
  if (!existsSync(sourcePath)) return;

  const content = JSON.parse(readFileSync(sourcePath, "utf8"));
  if (!Array.isArray(content.blocks) || content.blocks[0]?.tag !== "h1") return;

  await client.query(
    `INSERT INTO policy_documents (slug, version, blocks, updated_at)
     VALUES ('author-terms', 1, $1::jsonb, NOW())
     ON CONFLICT (slug) DO NOTHING`,
    [JSON.stringify(content.blocks)],
  );
  await client.query(
    `INSERT INTO policy_revisions (slug, version, blocks, created_at)
     VALUES ('author-terms', 1, $1::jsonb, NOW())
     ON CONFLICT (slug, version) DO NOTHING`,
    [JSON.stringify(content.blocks)],
  );
}

async function grantDevAuthorAccess(client: any, userId: string): Promise<void> {
  await client.query(
    `INSERT INTO author_access (user_id, state, granted_at)
     VALUES ($1::uuid, 'granted', NOW())
     ON CONFLICT (user_id) DO NOTHING`,
    [userId],
  );
  await client.query(
    `INSERT INTO author_acceptances (user_id, policy_slug, terms_version, accepted_at)
     VALUES ($1::uuid, 'author-terms', 1, NOW())
     ON CONFLICT (user_id, policy_slug, terms_version) DO NOTHING`,
    [userId],
  );
}

async function ensureDevUserPassword(
  client: any,
  userId: string,
  password: string,
): Promise<void> {
  const hash = await hashDevPassword(password);
  await client.query(
    `INSERT INTO password_credentials (user_id, password_hash)
     VALUES ($1::uuid, $2)
     ON CONFLICT (user_id) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [userId, hash],
  );
}

async function ensureDevAdminUser(client: any, password: string): Promise<string> {
  const email = "admin@local.com";
  const emailKey = email.toLowerCase();
  const existing = await client.query(
    `SELECT id FROM users WHERE email_key = $1`,
    [emailKey],
  );

  let userId: string;
  if (existing.rows.length > 0) {
    userId = existing.rows[0].id;
    await client.query(
      `UPDATE users
       SET role = 'admin',
           status = 'active',
           identity_state = 'ready',
           credential_state = 'ready',
           email_verified = true,
           updated_at = NOW()
       WHERE id = $1::uuid`,
      [userId],
    );
  } else {
    const usernameCheck = await client.query(
      `SELECT 1 FROM users WHERE username_key = 'admin'`,
    );
    const username = usernameCheck.rows.length === 0 ? "admin" : "admin_local";
    userId = deterministicId("user", `admin:${emailKey}`);
    await client.query(
      `INSERT INTO users (
         id, username, username_key, email, email_key, display_name, pen_name,
         role, status, identity_state, credential_state, email_verified,
         credential_generation, version, created_at, updated_at
       )
       VALUES ($1::uuid, $2, $3, $4, $5, 'Admin', 'Admin', 'admin', 'active', 'ready', 'ready', true, 1, 1, NOW(), NOW())`,
      [userId, username, username.toLowerCase(), email, emailKey],
    );
  }

  await ensureDevUserPassword(client, userId, password);
  return userId;
}

function parseCliSampleChapters(): number {
  if (process.argv.includes("--no-sample-chapters")) return 0;
  const arg = process.argv.find((a) => a.startsWith("--chapters="));
  if (!arg) return 100;
  const n = Number(arg.split("=")[1]);
  if (!Number.isInteger(n) || n < 0 || n > 200) {
    throw new Error("--chapters must be an integer between 0 and 200.");
  }
  return n;
}

if (require.main === module) {
  const isDryRun = process.argv.includes("--dry-run");
  const isCloudS3 = process.argv.includes("--cloud-s3");

  if (isDryRun) {
    console.log("=== Development Seed: Dry-Run Inventory Mode ===");
    runDryRun()
      .then((report) => {
        console.log(JSON.stringify(report, null, 2));
        console.log(`Discovered ${report.novels.totalDiscovered} novels.`);
        console.log(
          `Novels with real chapter bodies: ${report.novels.withActualChapterBodies}.`,
        );
        console.log(
          `Metadata-only novels (no fake bodies): ${report.novels.metadataOnlyWithoutBodies}.`,
        );
        console.log(`Total real chapters to seed: ${report.novels.totalRealChapters}.`);
        console.log(
          `Media assets verified ready via local bridge: ${report.mediaAssets.verifiedReadyCount} (${report.mediaAssets.filesFoundOnDisk} files verified on disk).`,
        );
      })
      .catch((err: any) => {
        console.error("Dry-run execution failed:", err?.message || err);
        process.exitCode = 1;
      });
  } else {
    if (!process.env.DATABASE_URL && !isCloudS3) {
      const envPath = resolve(__dirname, "../.env");
      if (existsSync(envPath) && typeof process.loadEnvFile === "function") {
        process.loadEnvFile(envPath);
      }
    }
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) {
      console.error(
        "Error: DATABASE_URL environment variable is required for live seeding. No fallback credentials are permitted.",
      );
      process.exitCode = 1;
    } else {
      console.log(`Validating safety guards for: ${redactUrl(dbUrl)}`);
      try {
        const sampleChaptersPerWork = parseCliSampleChapters();
        const enableAuthorAccess = !process.argv.includes("--no-author-access");
        const seedAdmin = !process.argv.includes("--no-admin");

        let seedPromise: Promise<SeedReport>;
        if (isCloudS3) {
          const cloudCfg = assertCloudSeedConfig(dbUrl, process.env);
          const authorPassword = process.argv.includes("--no-author-passwords")
            ? undefined
            : cloudCfg.demoPassword;
          console.log(
            `Cloud S3 guards passed (bucket=${cloudCfg.s3MediaBucket}, region=${cloudCfg.awsRegion}). Starting cloud seed (sampleChaptersPerWork=${sampleChaptersPerWork}, enableAuthorAccess=${enableAuthorAccess}, seedAdmin=${seedAdmin})...`,
          );
          seedPromise = runDevSeed(cloudCfg.databaseUrl, {
            sampleChaptersPerWork,
            enableAuthorAccess,
            authorPassword,
            seedAdmin,
            adminPassword: cloudCfg.adminPassword,
            devCoversDir: resolve(tmpdir(), "novelverse-cloud-covers"),
            allowTempDir: true,
            cloudS3: {
              bucket: cloudCfg.s3MediaBucket,
              region: cloudCfg.awsRegion,
            },
          });
        } else {
          assertSafeDatabaseUrl(dbUrl);
          const authorPassword = process.argv.includes("--no-author-passwords")
            ? undefined
            : process.env.SEED_AUTHOR_PASSWORD || "123456";
          console.log(
            `Guards passed. Starting development seed (sampleChaptersPerWork=${sampleChaptersPerWork}, enableAuthorAccess=${enableAuthorAccess}, seedAdmin=${seedAdmin})...`,
          );
          seedPromise = runDevSeed(dbUrl, {
            sampleChaptersPerWork,
            enableAuthorAccess,
            authorPassword,
            seedAdmin,
          });
        }

        seedPromise
          .then((report) => {
            if (
              !isCloudS3 &&
              report.canonicalMapping &&
              Object.keys(report.canonicalMapping).length > 0
            ) {
              const mappingPath = resolve(
                __dirname,
                "../../storage/import/canonical-model-mapping.json",
              );
              if (existsSync(dirname(mappingPath))) {
                atomicWriteJson(mappingPath, report.canonicalMapping);
              }
            }
            console.log("=== Seed Completed Successfully ===");
            console.log(JSON.stringify(report, null, 2));
          })
          .catch((err) => {
            console.error("Seed execution failed:", err);
            process.exitCode = 1;
          });
      } catch (err: any) {
        console.error("Guard validation error:", err.message);
        process.exitCode = 1;
      }
    }
  }
}
