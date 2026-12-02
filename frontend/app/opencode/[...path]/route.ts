import {
  checkPublicAiRateLimit,
  getOpenCodeServerToken,
  hasUnsafeOpenCodePath,
  isAdminCredentialDeletePath,
  isAdminIntegrationPath,
  isAllowedPublicOpenCodePath,
  verifyAdminBearer,
} from '../../../lib/opencode-proxy';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function getApiInternalBase(): string {
  return (process.env.API_INTERNAL_BASE_URL || 'http://127.0.0.1:4000').replace(
    /\/+$/,
    '',
  );
}

function getOpenCodeInternalBase(): string {
  return (process.env.OPENCODE_INTERNAL_URL || 'http://127.0.0.1:4096').replace(
    /\/+$/,
    '',
  );
}

async function handleProxy(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  const resolvedParams = await context.params;
  const pathSegments = resolvedParams.path || [];
  const reqUrl = new URL(req.url);

  if (hasUnsafeOpenCodePath(reqUrl.pathname, pathSegments)) {
    return Response.json(
      { error: 'Forbidden OpenCode path.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const isPublic = isAllowedPublicOpenCodePath(req.method, pathSegments);
  const isAdmin =
    isAdminIntegrationPath(pathSegments) ||
    isAdminCredentialDeletePath(req.method, pathSegments);

  if (!isPublic && !isAdmin) {
    return Response.json(
      { error: 'Forbidden OpenCode endpoint.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const apiInternalBase = getApiInternalBase();
  if (isAdmin && !isPublic) {
    const isAuthorized = await verifyAdminBearer(
      req.headers.get('authorization'),
      apiInternalBase,
    );
    if (!isAuthorized) {
      return Response.json(
        { error: 'Admin authorization required.' },
        { status: 403, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const upperMethod = req.method.toUpperCase();
  let rateBucket: 'session' | 'prompt' | null = null;
  if (upperMethod === 'POST' && pathSegments[0] === 'api' && pathSegments[1] === 'session') {
    if (pathSegments.length === 2) {
      rateBucket = 'session';
    } else if (pathSegments.length === 4 && pathSegments[3] === 'prompt') {
      rateBucket = 'prompt';
    }
  }

  if (rateBucket) {
    try {
      const rateCheck = await checkPublicAiRateLimit(
        rateBucket,
        req.headers,
        apiInternalBase,
        process.env.INTERNAL_PROXY_SECRET,
      );
      if (!rateCheck.allowed) {
        return Response.json(
          { error: 'Too many AI requests. Please try again later.' },
          {
            status: 429,
            headers: {
              'Cache-Control': 'no-store',
              'Retry-After': String(rateCheck.retryAfterSeconds ?? 60),
            },
          },
        );
      }
    } catch {
      return Response.json(
        { error: 'AI rate limiter is temporarily unavailable.' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      );
    }
  }

  const upstreamUrl = `${getOpenCodeInternalBase()}/${pathSegments
    .map((seg) => encodeURIComponent(seg))
    .join('/')}${reqUrl.search}`;

  let bodyBuffer: ArrayBuffer | undefined;
  if (upperMethod !== 'GET' && upperMethod !== 'HEAD') {
    const rawBody = await req.arrayBuffer();
    bodyBuffer = rawBody.byteLength > 0 ? rawBody : undefined;
  }

  const buildHeaders = (token: string): Record<string, string> => {
    const headers: Record<string, string> = {};
    const accept = req.headers.get('accept');
    const contentType = req.headers.get('content-type');
    if (accept) headers.Accept = accept;
    if (contentType) headers['Content-Type'] = contentType;
    if (token) {
      headers.Authorization = `Basic ${Buffer.from(`opencode:${token}`, 'utf8').toString('base64')}`;
    }
    return headers;
  };

  let upstream: Response;
  try {
    let token = await getOpenCodeServerToken();
    upstream = await fetch(upstreamUrl, {
      method: upperMethod,
      headers: buildHeaders(token),
      body: bodyBuffer,
      signal: req.signal,
    });

    if (
      upstream.status === 401 &&
      !process.env.OPENCODE_SERVER_TOKEN &&
      process.env.OPENCODE_TOKEN_SSM_PARAM
    ) {
      await upstream.body?.cancel().catch(() => {});
      token = await getOpenCodeServerToken({ forceRefresh: true });
      upstream = await fetch(upstreamUrl, {
        method: upperMethod,
        headers: buildHeaders(token),
        body: bodyBuffer,
        signal: req.signal,
      });
    }
  } catch (err) {
    if (req.signal?.aborted) {
      throw err;
    }
    return Response.json(
      { error: 'OpenCode engine is temporarily unavailable.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const responseHeaders = new Headers();
  const upstreamContentType = upstream.headers.get('content-type');
  if (upstreamContentType) {
    responseHeaders.set('Content-Type', upstreamContentType);
  }
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('X-Accel-Buffering', 'no');

  return new Response(upstream.status === 204 ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return handleProxy(req, context);
}

export async function POST(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return handleProxy(req, context);
}

export async function PUT(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return handleProxy(req, context);
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return handleProxy(req, context);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ path?: string[] }> },
): Promise<Response> {
  return handleProxy(req, context);
}

export async function OPTIONS(): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: {
      Allow: 'GET, POST, PUT, DELETE, PATCH, OPTIONS',
      'Cache-Control': 'no-store',
    },
  });
}
