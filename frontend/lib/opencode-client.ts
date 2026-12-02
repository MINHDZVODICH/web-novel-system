export const translationModel = { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' };
export type Connection = { url: string; password: string };
export type OpenCodeModelRef = { providerID: string; id: string; variant: string };
export type OpenCodeClientOptions = {
  bearerToken?: string;
  getBearerToken?: () => string | null | Promise<string | null>;
};

export class OpenCodeHttpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'OpenCodeHttpError';
    this.status = status;
  }
}

export function isOpenCodeLoopbackUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('/')) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isLoopbackHost =
      host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
    const path = parsed.pathname.replace(/\/+$/, '');
    return isLoopbackHost && path === '';
  } catch {
    return false;
  }
}

export type CatalogModelLike = {
  providerID: string;
  id: string;
  enabled?: boolean;
  variants: { id: string }[];
};

export function normalizeModelForCatalog(
  candidate: { providerID: string; id: string; variant?: string },
  enabledModels: CatalogModelLike[],
): OpenCodeModelRef | null {
  const matched = enabledModels.find(
    (m) => m.providerID === candidate.providerID && m.id === candidate.id,
  );
  if (!matched) {
    return null;
  }
  const wanted = (candidate.variant || '').trim();
  const variants = Array.isArray(matched.variants) ? matched.variants : [];
  const variant =
    variants.length === 0
      ? ''
      : variants.some((v) => v.id === wanted)
        ? wanted
        : variants[0]?.id || '';
  return {
    providerID: matched.providerID,
    id: matched.id,
    variant,
  };
}

export function isVariantSupportedForModel(
  selected: CatalogModelLike | undefined,
  variant: string,
): boolean {
  if (!selected) {
    return true;
  }
  const variants = Array.isArray(selected.variants) ? selected.variants : [];
  if (variants.length === 0) {
    return variant === '';
  }
  return variant === '' || variants.some((v) => v.id === variant);
}

export function resolveCloudConfigModelUpdate(
  prevModel: OpenCodeModelRef,
  activeModel: OpenCodeModelRef | null,
  enabledModels: CatalogModelLike[],
): OpenCodeModelRef {
  if (activeModel) {
    const normalizedActive = normalizeModelForCatalog(activeModel, enabledModels);
    if (normalizedActive) {
      return normalizedActive;
    }
  }
  const normalizedPrev = normalizeModelForCatalog(prevModel, enabledModels);
  if (normalizedPrev) {
    return normalizedPrev;
  }
  if (enabledModels.length > 0) {
    return {
      providerID: enabledModels[0].providerID,
      id: enabledModels[0].id,
      variant: enabledModels[0].variants[0]?.id || '',
    };
  }
  return prevModel;
}

export function resolveOpenCodeEndpoint(
  baseUrl: string,
  apiPath: string,
  origin?: string,
): string {
  const trimmed = (baseUrl || '').trim();
  if (!trimmed) {
    throw Error('Enter an HTTP(S) OpenCode URL without credentials.');
  }
  const normalizedPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;

  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//')) {
      throw Error('Enter an HTTP(S) OpenCode URL without credentials.');
    }
    const prefix = trimmed.replace(/\/+$/, '');
    const resolvedOrigin = (
      origin ??
      (typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '')
    ).replace(/\/+$/, '');
    return `${resolvedOrigin}${prefix}${normalizedPath}`;
  }

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw Error('Enter an HTTP(S) OpenCode URL without credentials.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw Error('Enter an HTTP(S) OpenCode URL without credentials.');
  }
  const prefix = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${prefix}${normalizedPath}`;
}

export function openCodeClient(connection: Connection, options?: OpenCodeClientOptions) {
  resolveOpenCodeEndpoint(connection.url, '/');
  return async function request(
    path: string,
    body?: unknown,
    signal?: AbortSignal,
    method?: string,
  ): Promise<any> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (connection.password) {
      headers.Authorization = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`opencode:${connection.password}`)))}`;
    } else if (options?.bearerToken || options?.getBearerToken) {
      const token = options.bearerToken || (await options.getBearerToken?.());
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    const endpoint = resolveOpenCodeEndpoint(connection.url, path);
    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: method || (body === undefined ? 'GET' : 'POST'),
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(15000)])
          : AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      const displayTarget = connection.url.startsWith('/')
        ? connection.url
        : (() => {
            try {
              return new URL(connection.url).origin;
            } catch {
              return connection.url;
            }
          })();
      throw Error(
        `Cannot connect to OpenCode at ${displayTarget}. Check Server URL, whether OpenCode is running, and CORS for ${typeof window === 'undefined' ? 'this website' : window.location.origin}.`,
      );
    }

    if (!response.ok) {
      if (response.status === 401) {
        throw new OpenCodeHttpError(
          'OpenCode authentication failed. Connect using an opencode pair link in OpenCode connection, or enter a valid server token and Retry.',
          401,
        );
      }
      if (response.status === 429) {
        throw new OpenCodeHttpError(
          'Too many AI requests. Please try again later.',
          429,
        );
      }
      if (response.status >= 400) {
        const errBody = await response.json().catch(() => null);
        const msg =
          typeof errBody?.error === 'string' && errBody.error
            ? errBody.error
            : typeof errBody?.error?.message === 'string' && errBody.error.message
              ? errBody.error.message
              : typeof errBody?.message === 'string' && errBody.message
                ? errBody.message
                : `OpenCode request failed (${response.status}).`;
        throw new OpenCodeHttpError(msg, response.status);
      }
    }
    return response.status === 204 ? null : response.json();
  };
}

export async function fetchActiveModel(
  connection: Connection,
  options?: { activeModelUrl?: string; signal?: AbortSignal },
): Promise<OpenCodeModelRef | null> {
  if (!options?.activeModelUrl && isOpenCodeLoopbackUrl(connection.url)) {
    return null;
  }
  try {
    const endpoint =
      options?.activeModelUrl || resolveOpenCodeEndpoint(connection.url, '/active-model');
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: options?.signal
        ? AbortSignal.any([options.signal, AbortSignal.timeout(5000)])
        : AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      return null;
    }
    const payload = (await response.json().catch(() => null)) as
      | { data?: { providerID?: unknown; id?: unknown; variant?: unknown } }
      | null;
    const data = payload?.data;
    if (
      data &&
      typeof data.providerID === 'string' &&
      data.providerID.trim() &&
      typeof data.id === 'string' &&
      data.id.trim()
    ) {
      return {
        providerID: data.providerID.trim(),
        id: data.id.trim(),
        variant: typeof data.variant === 'string' ? data.variant.trim() : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

export async function resolveDynamicModel(
  connection: Connection,
  preferred?: { providerID: string; id: string; variant?: string },
  options?: {
    activeModelUrl?: string;
    signal?: AbortSignal;
    envModel?: { providerID?: string; id?: string; variant?: string };
  },
): Promise<OpenCodeModelRef> {
  const catalog = await openCodeClient(connection)(
    '/api/model',
    undefined,
    options?.signal,
  );
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  const enabled = models.filter(
    (m: any) =>
      m &&
      m.enabled &&
      typeof m.id === 'string' &&
      m.id.trim() &&
      typeof m.providerID === 'string' &&
      m.providerID.trim(),
  );

  if (enabled.length === 0) {
    throw Error('The configured translation model is unavailable.');
  }

  const matchEnabled = (
    candidate?: { providerID?: string; id?: string; variant?: string } | null,
  ): OpenCodeModelRef | null => {
    if (!candidate?.providerID || !candidate?.id) {
      return null;
    }
    const found = enabled.find(
      (m: any) =>
        m.providerID === candidate.providerID && m.id === candidate.id,
    );
    if (!found) {
      return null;
    }
    const variants = Array.isArray(found.variants) ? found.variants : [];
    const wantedVariant = (candidate.variant || '').trim();
    const supportedVariant =
      wantedVariant && variants.some((v: any) => v?.id === wantedVariant)
        ? wantedVariant
        : '';
    return {
      providerID: found.providerID,
      id: found.id,
      variant: supportedVariant,
    };
  };

  // 1. Server active model (from /opencode/active-model in Cloud mode)
  const active = await fetchActiveModel(connection, {
    activeModelUrl: options?.activeModelUrl,
    signal: options?.signal,
  });
  const activeMatch = matchEnabled(active);
  if (activeMatch) {
    return activeMatch;
  }

  // 2. Environment-configured model
  const envProvider =
    options?.envModel?.providerID ??
    process.env.NEXT_PUBLIC_OPENCODE_PROVIDER ??
    '';
  const envId =
    options?.envModel?.id ?? process.env.NEXT_PUBLIC_OPENCODE_MODEL ?? '';
  const envVariant =
    options?.envModel?.variant ??
    process.env.NEXT_PUBLIC_OPENCODE_VARIANT ??
    '';
  if (envProvider && envId) {
    const envMatch = matchEnabled({
      providerID: envProvider,
      id: envId,
      variant: envVariant,
    });
    if (envMatch) {
      return envMatch;
    }
  }

  // 3. Preferred / saved model
  const preferredMatch = matchEnabled(preferred);
  if (preferredMatch) {
    return preferredMatch;
  }

  // 4. First enabled model fallback
  return matchEnabled({
    providerID: enabled[0].providerID,
    id: enabled[0].id,
    variant: '',
  })!;
}

export async function redeemPairingLink(link: string): Promise<Connection> {
  const url = new URL(link.trim());
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    !/^\/auth\/connect\/[\w-]+$/.test(url.pathname)
  ) {
    throw Error('Paste a valid link from opencode pair.');
  }
  const response = await fetch(url.href, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    throw Error('Pairing link expired or already used. Run opencode pair again.');
  }
  const session = await response.json();
  if (typeof session.token !== 'string' || !session.token) {
    throw Error('Invalid pairing response.');
  }
  return { url: url.origin, password: session.token };
}

export async function automaticPairing(): Promise<Connection> {
  let response: Response;
  try {
    response = await fetch('http://127.0.0.1:43127/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      signal: AbortSignal.timeout(120000),
    });
  } catch {
    throw Error(
      'Local pairing helper is unavailable. Restart the app with npm run dev, or run npm run pair:helper on this device.',
    );
  }
  const result = await response.json();
  if (!response.ok) throw Error(result.error || 'Automatic pairing failed.');
  if (typeof result.pairingUrl !== 'string') {
    throw Error('Invalid response from pairing helper.');
  }
  return redeemPairingLink(result.pairingUrl);
}

export async function stopEngine(): Promise<void> {
  let response: Response;
  try {
    response = await fetch('http://127.0.0.1:43127/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      signal: AbortSignal.timeout(40000),
    });
  } catch {
    throw Error(
      'Unable to reach the engine helper. Restart the app and try Stop engine again.',
    );
  }
  const result = await response.json();
  if (!response.ok || result.stopped !== true) {
    throw Error(result.error || 'Unable to stop the engine.');
  }
}

export function extractLocalOAuthRedirect(authUrl: string): string | null {
  try {
    const url = new URL(authUrl);
    const rawRedirect = url.searchParams.get('redirect_uri');
    if (!rawRedirect) return null;
    const redirect = new URL(rawRedirect);
    if (redirect.protocol !== 'http:' || !redirect.port) return null;
    if (redirect.hostname !== '127.0.0.1' && redirect.hostname !== 'localhost') {
      return null;
    }
    return redirect.href;
  } catch {
    return null;
  }
}

export function isLoopbackCallbackUrl(rawUrl: string): boolean {
  try {
    const url = new URL((rawUrl || '').trim());
    if (url.protocol !== 'http:' || url.username || url.password) {
      return false;
    }
    const host = url.hostname.toLowerCase();
    if (host !== '127.0.0.1' && host !== 'localhost' && host !== '[::1]' && host !== '::1') {
      return false;
    }
    const port = Number(url.port);
    return Number.isInteger(port) && port >= 1024 && port <= 65535;
  } catch {
    return false;
  }
}

export async function startOAuthCallbackForwarder(
  redirectUri: string,
): Promise<{ port: number }> {
  let response: Response;
  try {
    response = await fetch('http://127.0.0.1:43127/oauth-callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      body: JSON.stringify({ redirectUri }),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw Error(
      'Local pairing helper is unavailable. Restart the app with npm run dev, or run npm run pair:helper on this device.',
    );
  }
  if (response.status === 404) {
    throw Error(
      'Local pairing helper is outdated. Restart the app with npm run dev so OAuth callbacks can reach the AI engine.',
    );
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Error(result.error || 'Unable to start local OAuth callback forwarder.');
  }
  return result;
}

export async function stopOAuthCallbackForwarder(port?: number): Promise<void> {
  try {
    await fetch('http://127.0.0.1:43127/oauth-callback-stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      body: JSON.stringify(port ? { port } : {}),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Best-effort cleanup
  }
}

export type OpenCodeEvent = { type: string; data?: Record<string, any> };
/** Live-only SSE; callers must subscribe before submitting the prompt. */
export async function* openCodeEvents(
  connection: Connection,
  signal: AbortSignal,
): AsyncGenerator<OpenCodeEvent> {
  openCodeClient(connection); // Validate the URL before sending credentials.
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (connection.password) {
    headers.Authorization = `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`opencode:${connection.password}`)))}`;
  }
  const handshake = new AbortController();
  const timer = setTimeout(() => handshake.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(resolveOpenCodeEndpoint(connection.url, '/api/event'), {
      headers,
      signal: AbortSignal.any([signal, handshake.signal]),
    });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    throw Error(`OpenCode event subscription failed (${response.status}).`);
  }
  if (
    !response.headers.get('content-type')?.includes('text/event-stream') ||
    !response.body
  ) {
    throw Error('OpenCode did not return an event stream.');
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const frame = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        if (
          frame
            .split(/\r?\n/)
            .some(
              (line) =>
                line.startsWith('event:') &&
                line.includes('effect/http-api/stream/failure'),
            )
        ) {
          throw Error('OpenCode event stream failed.');
        }
        const payload = frame
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (!payload) continue;
        let event = JSON.parse(payload);
        if (typeof event === 'string') event = JSON.parse(event);
        if (event && typeof event === 'object' && typeof event.type === 'string') {
          yield event;
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
