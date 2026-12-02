import {
  getActiveModelConfig,
  setActiveModelConfig,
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

export async function GET(): Promise<Response> {
  try {
    const active = await getActiveModelConfig();
    return Response.json(
      { data: active },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Unable to load active model.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}

export async function PUT(req: Request): Promise<Response> {
  const authorized = await verifyAdminBearer(
    req.headers.get('authorization'),
    getApiInternalBase(),
  );
  if (!authorized) {
    return Response.json(
      { error: 'Admin authorization required.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: 'Invalid JSON request body.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const candidate = body as { providerID?: unknown; id?: unknown; variant?: unknown } | null;
  if (
    !candidate ||
    typeof candidate.providerID !== 'string' ||
    !candidate.providerID.trim() ||
    typeof candidate.id !== 'string' ||
    !candidate.id.trim() ||
    (candidate.variant !== undefined && typeof candidate.variant !== 'string')
  ) {
    return Response.json(
      { error: 'Choose a valid providerID, id, and optional variant.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  try {
    const saved = await setActiveModelConfig({
      providerID: candidate.providerID,
      id: candidate.id,
      variant: typeof candidate.variant === 'string' ? candidate.variant : '',
    });
    return Response.json(
      { data: saved },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : 'Unable to save active model.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
