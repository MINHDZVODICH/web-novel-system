import { isIP } from 'node:net';
import {
  GetParameterCommand,
  PutParameterCommand,
  SSMClient,
} from '@aws-sdk/client-ssm';

export type ActiveModelConfig = {
  providerID: string;
  id: string;
  variant: string;
};

const DEFAULT_ACTIVE_MODEL: ActiveModelConfig = {
  providerID: 'openai',
  id: 'gpt-6-luna',
  variant: 'none',
};

const ACTIVE_MODEL_CACHE_TTL_MS = 15_000;

let cachedServerToken: string | null = null;
let inFlightTokenPromise: Promise<string> | null = null;

let cachedActiveModel: { value: ActiveModelConfig; expiresAt: number } | null = null;
let inMemoryActiveModelOverride: ActiveModelConfig | null = null;
let ssmClientSingleton: SSMClient | null = null;

function getSsmClient(): SSMClient {
  if (!ssmClientSingleton) {
    ssmClientSingleton = new SSMClient({
      region: process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-southeast-1',
    });
  }
  return ssmClientSingleton;
}

export function hasUnsafePathSegments(pathSegments: string[]): boolean {
  if (!Array.isArray(pathSegments) || pathSegments.length === 0) {
    return true;
  }
  for (const seg of pathSegments) {
    if (typeof seg !== 'string' || seg.length === 0) {
      return true;
    }
    if (seg === '.' || seg === '..') {
      return true;
    }
    if (seg.includes('/') || seg.includes('\\') || seg.includes('\0')) {
      return true;
    }
    if (/%2e|%2f|%5c|%00/i.test(seg)) {
      return true;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return true;
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\0') ||
      /%2e|%2f|%5c|%00/i.test(decoded)
    ) {
      return true;
    }
  }
  return false;
}

export function hasUnsafeOpenCodePath(rawPathname: string, pathSegments: string[]): boolean {
  if (hasUnsafePathSegments(pathSegments)) {
    return true;
  }
  if (!rawPathname.startsWith('/opencode')) {
    return true;
  }
  const rawSuffix = rawPathname.slice('/opencode'.length);
  if (/%2e|%2f|%5c|%00/i.test(rawSuffix)) {
    return true;
  }
  if (rawSuffix.includes('\\') || rawSuffix.includes('//')) {
    return true;
  }
  const rawParts = rawSuffix.split('/').filter((part) => part.length > 0);
  if (rawParts.some((part) => part === '.' || part === '..')) {
    return true;
  }
  return false;
}

export function isAllowedPublicOpenCodePath(
  method: string,
  pathSegments: string[],
): boolean {
  if (hasUnsafePathSegments(pathSegments)) {
    return false;
  }
  const upper = (method || '').toUpperCase();
  if (upper === 'GET') {
    if (pathSegments.length === 2 && pathSegments[0] === 'api') {
      return (
        pathSegments[1] === 'info' ||
        pathSegments[1] === 'model' ||
        pathSegments[1] === 'event'
      );
    }
    return (
      pathSegments.length === 4 &&
      pathSegments[0] === 'api' &&
      pathSegments[1] === 'session' &&
      pathSegments[3] === 'message'
    );
  }
  if (upper === 'POST') {
    if (
      pathSegments.length === 2 &&
      pathSegments[0] === 'api' &&
      pathSegments[1] === 'session'
    ) {
      return true;
    }
    return (
      pathSegments.length === 4 &&
      pathSegments[0] === 'api' &&
      pathSegments[1] === 'session' &&
      (pathSegments[3] === 'prompt' || pathSegments[3] === 'interrupt')
    );
  }
  if (upper === 'DELETE') {
    return (
      pathSegments.length === 3 &&
      pathSegments[0] === 'api' &&
      pathSegments[1] === 'session'
    );
  }
  return false;
}

export function isAdminIntegrationPath(pathSegments: string[]): boolean {
  if (hasUnsafePathSegments(pathSegments)) {
    return false;
  }
  return (
    pathSegments.length >= 2 &&
    pathSegments[0] === 'api' &&
    pathSegments[1] === 'integration'
  );
}

export function isAdminCredentialDeletePath(
  method: string,
  pathSegments: string[],
): boolean {
  if (hasUnsafePathSegments(pathSegments)) {
    return false;
  }
  return (
    (method || '').toUpperCase() === 'DELETE' &&
    pathSegments.length === 3 &&
    pathSegments[0] === 'api' &&
    pathSegments[1] === 'credential' &&
    pathSegments[2].trim().length > 0
  );
}

export async function verifyAdminBearer(
  authHeader: string | null,
  apiInternalBase: string,
): Promise<boolean> {
  if (!authHeader) {
    return false;
  }
  const trimmed = authHeader.trim();
  if (!/^Bearer\s+\S+$/i.test(trimmed)) {
    return false;
  }
  const base = apiInternalBase.replace(/\/+$/, '');
  try {
    const response = await fetch(`${base}/api/v1/me`, {
      method: 'GET',
      headers: {
        Authorization: trimmed,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return false;
    }
    const payload = (await response.json().catch(() => null)) as
      | { data?: { role?: unknown; user?: { role?: unknown } }; role?: unknown }
      | null;
    const role = payload?.data?.role ?? payload?.data?.user?.role ?? payload?.role;
    return role === 'admin';
  } catch {
    return false;
  }
}

function normalizeValidIp(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') {
    return null;
  }
  let candidate = raw.trim();
  if (!candidate) {
    return null;
  }
  if (candidate.startsWith('::ffff:')) {
    const mapped = candidate.slice(7);
    if (isIP(mapped) === 4) {
      candidate = mapped;
    }
  }
  if (isIP(candidate) === 0) {
    return null;
  }
  return candidate.toLowerCase();
}

export function extractViewerIp(headers: Headers): string | null {
  const rawTrust = Number(process.env.TRUST_PROXY_HOPS || '2');
  const trustHops =
    Number.isFinite(rawTrust) && rawTrust >= 1 ? Math.floor(rawTrust) : 2;

  const xff = headers.get('x-forwarded-for');
  if (xff) {
    const validIps = xff
      .split(',')
      .map((entry) => normalizeValidIp(entry))
      .filter((entry): entry is string => entry !== null);
    if (validIps.length > 0) {
      const index = Math.max(0, validIps.length - trustHops);
      return validIps[index];
    }
  }

  return normalizeValidIp(headers.get('x-real-ip'));
}

export async function checkPublicAiRateLimit(
  bucket: 'session' | 'prompt',
  headers: Headers,
  apiInternalBase: string,
  secret?: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const clientIp = extractViewerIp(headers);
  const outgoingHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (secret) {
    outgoingHeaders['x-internal-secret'] = secret;
  }
  const forwardedFor = headers.get('x-forwarded-for');
  if (forwardedFor) {
    outgoingHeaders['x-forwarded-for'] = forwardedFor;
  }

  const base = apiInternalBase.replace(/\/+$/, '');
  const response = await fetch(`${base}/api/v1/internal/ai-rate-limit`, {
    method: 'POST',
    headers: outgoingHeaders,
    body: JSON.stringify(clientIp ? { bucket, clientIp } : { bucket }),
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 429) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { details?: { retryAfterSeconds?: unknown } } }
      | null;
    const rawRetry =
      payload?.error?.details?.retryAfterSeconds ??
      Number(response.headers.get('retry-after') || '60');
    const numericRetry = Number(rawRetry);
    const retryAfterSeconds =
      Number.isFinite(numericRetry) && numericRetry > 0
        ? Math.ceil(numericRetry)
        : 60;
    return { allowed: false, retryAfterSeconds };
  }

  if (!response.ok) {
    throw new Error(`AI rate-limit check failed (${response.status}).`);
  }

  const payload = (await response.json().catch(() => null)) as
    | { data?: { allowed?: boolean } }
    | null;
  return { allowed: payload?.data?.allowed !== false };
}

export async function getOpenCodeServerToken(options?: {
  forceRefresh?: boolean;
  ssmClient?: { send: (command: GetParameterCommand) => Promise<{ Parameter?: { Value?: string } }> };
}): Promise<string> {
  const envToken = process.env.OPENCODE_SERVER_TOKEN;
  if (envToken) {
    return envToken;
  }
  const paramName = process.env.OPENCODE_TOKEN_SSM_PARAM;
  if (!paramName) {
    return '';
  }
  if (!options?.forceRefresh && cachedServerToken !== null) {
    return cachedServerToken;
  }
  if (!options?.forceRefresh && inFlightTokenPromise) {
    return inFlightTokenPromise;
  }

  const client = options?.ssmClient || getSsmClient();
  const loadPromise = (async () => {
    const result = await client.send(
      new GetParameterCommand({
        Name: paramName,
        WithDecryption: true,
      }),
    );
    const token = result.Parameter?.Value || '';
    cachedServerToken = token;
    return token;
  })();

  inFlightTokenPromise = loadPromise;
  try {
    return await loadPromise;
  } finally {
    if (inFlightTokenPromise === loadPromise) {
      inFlightTokenPromise = null;
    }
  }
}

function defaultEnvActiveModel(): ActiveModelConfig {
  const providerID = process.env.NEXT_PUBLIC_OPENCODE_PROVIDER?.trim();
  const id = process.env.NEXT_PUBLIC_OPENCODE_MODEL?.trim();
  const variant = process.env.NEXT_PUBLIC_OPENCODE_VARIANT?.trim() || '';
  if (providerID && id) {
    return { providerID, id, variant };
  }
  return { ...DEFAULT_ACTIVE_MODEL };
}

function parseActiveModelJson(raw: string | undefined): ActiveModelConfig | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ActiveModelConfig> | null;
    if (
      parsed &&
      typeof parsed.providerID === 'string' &&
      parsed.providerID.trim() &&
      typeof parsed.id === 'string' &&
      parsed.id.trim()
    ) {
      return {
        providerID: parsed.providerID.trim(),
        id: parsed.id.trim(),
        variant: typeof parsed.variant === 'string' ? parsed.variant.trim() : '',
      };
    }
  } catch {
    // Ignore malformed SSM value and fall back cleanly.
  }
  return null;
}

export async function getActiveModelConfig(options?: {
  forceRefresh?: boolean;
  ssmClient?: { send: (command: GetParameterCommand) => Promise<{ Parameter?: { Value?: string } }> };
}): Promise<ActiveModelConfig> {
  if (
    !options?.forceRefresh &&
    cachedActiveModel &&
    cachedActiveModel.expiresAt > Date.now()
  ) {
    return cachedActiveModel.value;
  }

  const paramName = process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
  if (paramName) {
    try {
      const client = options?.ssmClient || getSsmClient();
      const result = await client.send(
        new GetParameterCommand({
          Name: paramName,
          WithDecryption: false,
        }),
      );
      const parsed = parseActiveModelJson(result.Parameter?.Value);
      if (parsed) {
        cachedActiveModel = {
          value: parsed,
          expiresAt: Date.now() + ACTIVE_MODEL_CACHE_TTL_MS,
        };
        return parsed;
      }
    } catch (error) {
      const name = error && typeof error === 'object' && 'name' in error ? String((error as { name?: unknown }).name) : '';
      if (name !== 'ParameterNotFound') {
        throw error;
      }
    }
  }

  if (inMemoryActiveModelOverride) {
    return inMemoryActiveModelOverride;
  }

  const fallback = defaultEnvActiveModel();
  cachedActiveModel = {
    value: fallback,
    expiresAt: Date.now() + ACTIVE_MODEL_CACHE_TTL_MS,
  };
  return fallback;
}

export async function setActiveModelConfig(
  input: ActiveModelConfig,
  options?: {
    ssmClient?: { send: (command: PutParameterCommand) => Promise<unknown> };
  },
): Promise<ActiveModelConfig> {
  const normalized: ActiveModelConfig = {
    providerID: input.providerID.trim(),
    id: input.id.trim(),
    variant: (input.variant || '').trim(),
  };
  const paramName = process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
  if (paramName) {
    const client = options?.ssmClient || getSsmClient();
    await client.send(
      new PutParameterCommand({
        Name: paramName,
        Value: JSON.stringify(normalized),
        Type: 'String',
        Overwrite: true,
      }),
    );
  } else {
    inMemoryActiveModelOverride = normalized;
  }
  cachedActiveModel = {
    value: normalized,
    expiresAt: Date.now() + ACTIVE_MODEL_CACHE_TTL_MS,
  };
  return normalized;
}
