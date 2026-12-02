import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { loadReadingPolicy, type ReadingPolicy } from "./reading-policy";
export const APP_CONFIG = Symbol("AppConfig");
export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  fromEmail: string;
}

export interface AppConfig {
  rankingsCursorSecret?: string;
  readingPolicy?: ReadingPolicy;
  readingTrustedProxies?: string[];
  databaseUrl: string;
  webOrigin: string;
  appUrl: string;
  port: number;
  nodeEnv: string;
  localDemoPassword?: string;
  googleOAuth?: { clientId: string; clientSecret: string };
  jwtSigningKey: string;
  jwtKeyId: string;
  jwtPreviousKeys: Record<string, string>;
  resetTokenOutboxKey: Buffer;
  mediaBucket?: string;
  mediaDomain?: string;
  mediaKeyId?: string;
  mediaPrivateKey?: string;
  mediaResultQueueUrl?: string;
  mediaVerifyQueueUrl?: string;
  awsRegion?: string;
  sesFromEmail?: string;
  smtp?: SmtpConfig;
  localAssetBridge?: boolean;
  localAssetOrigin?: string;
  localAssetRootDir?: string;
  redisUrl?: string;
  trustProxyHops: number;
  internalProxySecret?: string;
}

function parseSmtpConfig(env: NodeJS.ProcessEnv): SmtpConfig | undefined {
  const host = env.SMTP_HOST?.trim() || "";
  const portRaw = env.SMTP_PORT?.trim() || "";
  const user = env.SMTP_USER?.trim() || "";
  const pass = env.SMTP_PASS?.trim() || "";
  const fromEmailRaw = env.SMTP_FROM_EMAIL?.trim() || "";
  const secureRaw = env.SMTP_SECURE?.trim() || "";

  if (!host && !portRaw && !user && !pass && !fromEmailRaw && !secureRaw) {
    return undefined;
  }
  if (!host || !user || !pass) {
    throw new Error(
      "Incomplete SMTP configuration: SMTP_HOST, SMTP_USER, and SMTP_PASS are required when SMTP is enabled.",
    );
  }

  const port = portRaw ? Number(portRaw) : 465;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid port number");
  }

  let secure: boolean;
  if (secureRaw) {
    if (secureRaw !== "true" && secureRaw !== "false") {
      throw new Error("SMTP_SECURE must be true or false");
    }
    secure = secureRaw === "true";
  } else {
    secure = port === 465;
  }

  const fromEmail = fromEmailRaw || user;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)) {
    throw new Error("SMTP_FROM_EMAIL must be a valid email address");
  }

  return { host, port, secure, user, pass, fromEmail };
}
function resolveOutboxKey(
  env: NodeJS.ProcessEnv,
  nodeEnv: string,
  signingKey: string,
): Buffer {
  const raw = env.RESET_TOKEN_OUTBOX_KEY;
  if (raw) {
    if (raw.startsWith("CHANGE_ME"))
      throw new Error("RESET_TOKEN_OUTBOX_KEY must not be a placeholder");
    if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
    if (nodeEnv === "production" || raw.length < 32)
      throw new Error(
        "RESET_TOKEN_OUTBOX_KEY must be a 64-character hex key (32 bytes)",
      );
    return createHmac("sha256", raw).update("novelverse-outbox").digest();
  }
  if (nodeEnv === "production")
    throw new Error("RESET_TOKEN_OUTBOX_KEY is required in production");
  // Derive from already-validated JWT_SIGNING_KEY so dev/test never uses a static fallback literal.
  return createHmac("sha256", signingKey).update("novelverse-outbox").digest();
}
export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  if (!env.DATABASE_URL) throw new Error("DATABASE_URL is required");
  const origin = env.WEB_ORIGIN || "http://127.0.0.1:3001";
  const parsed = new URL(origin);
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.origin !== origin
  )
    throw new Error("WEB_ORIGIN must be an origin");
  const signing = env.JWT_SIGNING_KEY;
  if (!signing || signing.length < 32 || signing.startsWith("CHANGE_ME"))
    throw new Error("JWT_SIGNING_KEY must contain at least 32 characters");
  const port = Number(env.PORT || 4000);
  if (!Number.isInteger(port) || port < 0 || port > 65535)
    throw new Error("PORT is invalid");
  let previous: Record<string, string> = {};
  if (env.JWT_PREVIOUS_KEYS) {
    try {
      previous = JSON.parse(env.JWT_PREVIOUS_KEYS);
    } catch {
      throw new Error("JWT_PREVIOUS_KEYS must be a key map");
    }
    if (
      !previous ||
      Array.isArray(previous) ||
      typeof previous !== "object" ||
      Object.values(previous).some(
        (v) => typeof v !== "string" || v.length < 32,
      )
    )
      throw new Error("JWT_PREVIOUS_KEYS contains an invalid key");
  }
  const rankingKey = env.RANKINGS_CURSOR_SECRET;
  if (
    rankingKey !== undefined &&
    (Buffer.byteLength(rankingKey) < 32 ||
      rankingKey.startsWith("CHANGE_ME") ||
      rankingKey === signing)
  )
    throw new Error(
      "RANKINGS_CURSOR_SECRET must be a distinct secret of at least32 bytes",
    );
  const proxies = (env.READING_TRUSTED_PROXIES || " ")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (proxies.some((p) => !isIP(p)))
    throw new Error("READING_TRUSTED_PROXIES must contain IP addresses");
  const nodeEnv = env.NODE_ENV || "development";
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  const parsedOriginUrl = new URL(origin);
  const isLoopbackOrigin = ["localhost", "127.0.0.1"].includes(parsedOriginUrl.hostname);
  const googleOAuth =
    googleClientId &&
    googleClientSecret &&
    (parsedOriginUrl.protocol === "https:" || (nodeEnv === "development" && isLoopbackOrigin))
      ? { clientId: googleClientId, clientSecret: googleClientSecret }
      : undefined;
  const localDemoPassword = env.LOCAL_DEMO_PASSWORD || undefined;
  if (
    localDemoPassword &&
    (nodeEnv !== "development" ||
      new URL(env.DATABASE_URL).hostname !== "127.0.0.1" ||
      new URL(origin).hostname !== "127.0.0.1")
  ) {
    throw new Error("LOCAL_DEMO_PASSWORD requires loopback development.");
  }
  const resetTokenOutboxKey = resolveOutboxKey(env, nodeEnv, signing);
  const appUrlRaw = env.APP_URL || origin;
  const parsedAppUrl = new URL(appUrlRaw);
  if (
    !["http:", "https:"].includes(parsedAppUrl.protocol) ||
    parsedAppUrl.origin !== appUrlRaw
  )
    throw new Error("APP_URL must be an origin");
  const sesFromEmail = env.SES_FROM_EMAIL?.trim() || undefined;
  if (sesFromEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sesFromEmail))
    throw new Error("SES_FROM_EMAIL must be a valid email address");
  const smtp = parseSmtpConfig(env);
  const localAssetBridge =
    env.LOCAL_ASSET_BRIDGE === "true" ||
    env.ENABLE_LOCAL_DEV_STORAGE === "true";
  if (localAssetBridge && nodeEnv === "production") {
    throw new Error("LOCAL_ASSET_BRIDGE is strictly prohibited in production.");
  }
  const localAssetOrigin = env.LOCAL_ASSET_ORIGIN?.trim() || origin;
  const redisUrl = env.REDIS_URL?.trim() || undefined;
  if (redisUrl) {
    let parsedRedis: URL;
    try {
      parsedRedis = new URL(redisUrl);
    } catch {
      throw new Error("REDIS_URL must be a valid redis:// or rediss:// URL");
    }
    if (
      !["redis:", "rediss:"].includes(parsedRedis.protocol) ||
      !parsedRedis.hostname
    ) {
      throw new Error("REDIS_URL must use redis:// or rediss:// protocol");
    }
  }
  const trustProxyRaw = env.TRUST_PROXY_HOPS?.trim();
  const trustProxyHops =
    trustProxyRaw === undefined || trustProxyRaw === ""
      ? 0
      : Number(trustProxyRaw);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw new Error("TRUST_PROXY_HOPS must be a non-negative integer");
  }
  const internalProxySecret = env.INTERNAL_PROXY_SECRET?.trim() || undefined;
  return {
    rankingsCursorSecret: rankingKey,
    readingTrustedProxies: proxies,
    readingPolicy: loadReadingPolicy(env),
    databaseUrl: env.DATABASE_URL,
    webOrigin: origin,
    appUrl: appUrlRaw,
    port,
    nodeEnv,
    localDemoPassword,
    googleOAuth,
    jwtSigningKey: signing,
    jwtKeyId: env.JWT_KEY_ID || "current",
    jwtPreviousKeys: previous,
    resetTokenOutboxKey,
    mediaBucket: env.S3_MEDIA_BUCKET,
    mediaDomain: env.CLOUDFRONT_MEDIA_DOMAIN,
    mediaKeyId: env.CLOUDFRONT_KEY_PAIR_ID,
    mediaPrivateKey: env.CLOUDFRONT_PRIVATE_KEY?.replace(/\\n/g, "\n"),
    mediaResultQueueUrl: env.MEDIA_RESULT_QUEUE_URL,
    mediaVerifyQueueUrl: env.MEDIA_VERIFY_QUEUE_URL,
    awsRegion: env.AWS_REGION,
    sesFromEmail,
    smtp,
    localAssetBridge,
    localAssetOrigin,
    localAssetRootDir: env.LOCAL_ASSET_ROOT_DIR?.trim() || undefined,
    redisUrl,
    trustProxyHops,
    internalProxySecret,
  };
}
