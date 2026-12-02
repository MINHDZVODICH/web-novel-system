import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire, registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { SSMClient } from '@aws-sdk/client-ssm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendRoot = path.resolve(__dirname, '..');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const targetBase = path.resolve(frontendRoot, specifier.slice(2));
      for (const candidate of [targetBase, `${targetBase}.ts`, `${targetBase}.tsx`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !path.extname(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const targetBase = path.resolve(parentDir, specifier);
      for (const candidate of [`${targetBase}.ts`, `${targetBase}.tsx`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return nextResolve(pathToFileURL(candidate).href, context);
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const require = createRequire(import.meta.url);

const {
  isAllowedPublicOpenCodePath,
  isAdminIntegrationPath,
  isAdminCredentialDeletePath,
  hasUnsafeOpenCodePath,
  verifyAdminBearer,
  checkPublicAiRateLimit,
  extractViewerIp,
  getOpenCodeServerToken,
  getActiveModelConfig,
  setActiveModelConfig,
} = require('../lib/opencode-proxy.ts') as typeof import('../lib/opencode-proxy');

const {
  isOpenCodeLoopbackUrl,
  isLoopbackCallbackUrl,
  resolveOpenCodeEndpoint,
  resolveDynamicModel,
  normalizeModelForCatalog,
  isVariantSupportedForModel,
  resolveCloudConfigModelUpdate,
} = require('../lib/opencode-client.ts') as typeof import('../lib/opencode-client');

const {
  streamChapterTranslation,
} = require('../lib/opencode-translation.ts') as typeof import('../lib/opencode-translation');

const {
  createStoryAdvisorController,
} = require('../lib/story-advisor.ts') as typeof import('../lib/story-advisor');

const proxyRoute = require('../app/opencode/[...path]/route.ts') as typeof import('../app/opencode/[...path]/route');
const activeModelRoute = require('../app/opencode/active-model/route.ts') as typeof import('../app/opencode/active-model/route');

test('isAllowedPublicOpenCodePath enforces allowlist and rejects traversal or admin/pairing paths', () => {
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'info']), true);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'model']), true);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'event']), true);
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'session']), true);
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'session', 's1', 'prompt']), true);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'session', 's1', 'message']), true);
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'session', 's1', 'interrupt']), true);
  assert.equal(isAllowedPublicOpenCodePath('DELETE', ['api', 'session', 's1']), true);

  // Admin & pairing endpoints must be rejected
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'integration', 'openai', 'connect', 'key']), false);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'integration']), false);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['auth', 'connect', 'abc']), false);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'session']), false);
  assert.equal(isAllowedPublicOpenCodePath('DELETE', ['api', 'info']), false);

  // Traversal / encoded traversal must be rejected
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', '..', 'info']), false);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', '%2e%2e', 'info']), false);
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'session', '..', 'prompt']), false);
  assert.equal(isAllowedPublicOpenCodePath('POST', ['api', 'session', 's1%2f..', 'prompt']), false);
  assert.equal(hasUnsafeOpenCodePath('/opencode/api/session/%2e%2e/integration', ['api', 'integration']), true);
  assert.equal(hasUnsafeOpenCodePath('/opencode/api/info', ['api', 'info']), false);

  // Admin integration & credential delete check
  assert.equal(isAdminIntegrationPath(['api', 'integration']), true);
  assert.equal(isAdminIntegrationPath(['api', 'integration', 'openai', 'connect', 'key']), true);
  assert.equal(isAdminIntegrationPath(['api', 'integration', '..', 'session']), false);
  assert.equal(isAdminIntegrationPath(['auth', 'connect', 'abc']), false);
  assert.equal(isAdminCredentialDeletePath('DELETE', ['api', 'credential', 'cred_123']), true);
  assert.equal(isAdminCredentialDeletePath('GET', ['api', 'credential']), false);
  assert.equal(isAdminCredentialDeletePath('GET', ['api', 'credential', 'cred_123']), false);
  assert.equal(isAdminCredentialDeletePath('POST', ['api', 'credential']), false);
  assert.equal(isAdminCredentialDeletePath('DELETE', ['api', 'credential']), false);
  assert.equal(isAdminCredentialDeletePath('DELETE', ['api', 'credential', 'cred_123', 'extra']), false);
  assert.equal(isAdminCredentialDeletePath('DELETE', ['api', 'credential', '..']), false);
  assert.equal(isAllowedPublicOpenCodePath('GET', ['api', 'credential']), false);
  assert.equal(isAllowedPublicOpenCodePath('DELETE', ['api', 'credential', 'cred_123']), false);
});

test('isLoopbackCallbackUrl accepts http loopback URLs with ephemeral port and rejects unsafe targets', () => {
  assert.equal(isLoopbackCallbackUrl('http://127.0.0.1:35433/auth/callback?code=abc'), true);
  assert.equal(isLoopbackCallbackUrl('http://localhost:1455/auth/callback?code=abc&state=xyz'), true);
  assert.equal(isLoopbackCallbackUrl('http://[::1]:1456/auth/callback#access_token=tok'), true);
  assert.equal(isLoopbackCallbackUrl('https://127.0.0.1:35433/auth/callback?code=abc'), false);
  assert.equal(isLoopbackCallbackUrl('http://127.0.0.1/auth/callback?code=abc'), false);
  assert.equal(isLoopbackCallbackUrl('http://example.com:35433/auth/callback?code=abc'), false);
  assert.equal(isLoopbackCallbackUrl('http://user:pass@127.0.0.1:35433/auth/callback'), false);
  assert.equal(isLoopbackCallbackUrl('not-a-url'), false);
});

test('isOpenCodeLoopbackUrl distinguishes direct loopback OpenCode from /opencode proxy URLs', () => {
  assert.equal(isOpenCodeLoopbackUrl('http://127.0.0.1:4096'), true);
  assert.equal(isOpenCodeLoopbackUrl('http://127.0.0.1:4096/'), true);
  assert.equal(isOpenCodeLoopbackUrl('http://localhost:4096'), true);
  assert.equal(isOpenCodeLoopbackUrl('http://[::1]:4096'), true);

  assert.equal(isOpenCodeLoopbackUrl('/opencode'), false);
  assert.equal(isOpenCodeLoopbackUrl('http://localhost:3000/opencode'), false);
  assert.equal(isOpenCodeLoopbackUrl('http://127.0.0.1:3000/opencode'), false);
  assert.equal(isOpenCodeLoopbackUrl('http://[::1]:3000/opencode'), false);
  assert.equal(isOpenCodeLoopbackUrl('https://d123.cloudfront.net/opencode'), false);
});

test('resolveOpenCodeEndpoint supports relative /opencode prefix and loopback URLs', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: { location: { origin: string } } }).window = {
    location: { origin: 'https://d123.cloudfront.net' },
  };
  try {
    assert.equal(
      resolveOpenCodeEndpoint('/opencode', '/api/session'),
      'https://d123.cloudfront.net/opencode/api/session',
    );
    assert.equal(
      resolveOpenCodeEndpoint('/opencode/', 'api/event'),
      'https://d123.cloudfront.net/opencode/api/event',
    );
    assert.equal(
      resolveOpenCodeEndpoint('https://d123.cloudfront.net/opencode', '/api/event'),
      'https://d123.cloudfront.net/opencode/api/event',
    );
    assert.equal(
      resolveOpenCodeEndpoint('http://127.0.0.1:4096', '/api/event'),
      'http://127.0.0.1:4096/api/event',
    );
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('normalizeModelForCatalog normalizes unsupported or empty variants cleanly', () => {
  const catalog = [
    { providerID: 'openai', id: 'gpt-4o-mini', enabled: true, variants: [] },
    { providerID: 'openai', id: 'o3', enabled: true, variants: [{ id: 'low' }, { id: 'high' }] },
  ];
  assert.deepEqual(
    normalizeModelForCatalog({ providerID: 'openai', id: 'gpt-4o-mini', variant: 'none' }, catalog),
    { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
  );
  assert.deepEqual(
    normalizeModelForCatalog({ providerID: 'openai', id: 'o3', variant: 'none' }, catalog),
    { providerID: 'openai', id: 'o3', variant: 'low' },
  );
  assert.deepEqual(
    normalizeModelForCatalog({ providerID: 'openai', id: 'o3', variant: 'high' }, catalog),
    { providerID: 'openai', id: 'o3', variant: 'high' },
  );
  assert.equal(
    normalizeModelForCatalog({ providerID: 'openai', id: 'gpt-6-luna', variant: 'none' }, catalog),
    null,
  );
  assert.equal(isVariantSupportedForModel(catalog[0], ''), true);
  assert.equal(isVariantSupportedForModel(catalog[0], 'none'), false);
  assert.equal(isVariantSupportedForModel(catalog[1], ''), true);
  assert.equal(isVariantSupportedForModel(catalog[1], 'high'), true);
  assert.equal(isVariantSupportedForModel(catalog[1], 'none'), false);

  // Active model { variant: 'none' } against empty-variants model normalizes to ''
  assert.deepEqual(
    resolveCloudConfigModelUpdate(
      { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' },
      { providerID: 'openai', id: 'gpt-4o-mini', variant: 'none' },
      catalog,
    ),
    { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
  );
  // Preserves valid prevModel when active is null
  assert.deepEqual(
    resolveCloudConfigModelUpdate(
      { providerID: 'openai', id: 'o3', variant: 'high' },
      null,
      catalog,
    ),
    { providerID: 'openai', id: 'o3', variant: 'high' },
  );
});

test('resolveDynamicModel picks active model, env model, preferred model, or first enabled model', async () => {
  const originalFetch = globalThis.fetch;
  try {
    // 1. Server active model wins when enabled
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/active-model')) {
        return Response.json({ data: { providerID: 'anthropic', id: 'claude-3-5-haiku', variant: '' } });
      }
      if (url.endsWith('/api/model')) {
        return Response.json({
          data: [
            { providerID: 'openai', id: 'gpt-4o-mini', enabled: true, variants: [] },
            { providerID: 'anthropic', id: 'claude-3-5-haiku', enabled: true, variants: [] },
          ],
        });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const pickedActive = await resolveDynamicModel(
      { url: 'https://d123.cloudfront.net/opencode', password: '' },
      { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' },
      { activeModelUrl: 'https://d123.cloudfront.net/opencode/active-model' },
    );
    assert.deepEqual(pickedActive, { providerID: 'anthropic', id: 'claude-3-5-haiku', variant: '' });

    // 2. Falls back to env model if active model is absent/disabled
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/active-model')) {
        return Response.json({ data: { providerID: 'openai', id: 'disabled-model', variant: '' } });
      }
      if (url.endsWith('/api/model')) {
        return Response.json({
          data: [
            { providerID: 'openai', id: 'gpt-4o-mini', enabled: true, variants: [] },
            { providerID: 'openai', id: 'gpt-4o', enabled: true, variants: [{ id: 'high' }] },
          ],
        });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const pickedEnv = await resolveDynamicModel(
      { url: 'https://d123.cloudfront.net/opencode', password: '' },
      { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' },
      {
        activeModelUrl: 'https://d123.cloudfront.net/opencode/active-model',
        envModel: { providerID: 'openai', id: 'gpt-4o', variant: 'high' },
      },
    );
    assert.deepEqual(pickedEnv, { providerID: 'openai', id: 'gpt-4o', variant: 'high' });

    // 3. Falls back to first enabled model when gpt-6-luna is absent
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/model')) {
        return Response.json({
          data: [
            { providerID: 'openai', id: 'disabled-one', enabled: false, variants: [] },
            { providerID: 'openai', id: 'gpt-4o-mini', enabled: true, variants: [] },
          ],
        });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const pickedFirst = await resolveDynamicModel(
      { url: 'http://127.0.0.1:4096', password: 'tok' },
      { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' },
    );
    assert.deepEqual(pickedFirst, { providerID: 'openai', id: 'gpt-4o-mini', variant: '' });

    // 4. Throws when zero enabled models exist
    globalThis.fetch = (async () => Response.json({ data: [] })) as typeof fetch;
    await assert.rejects(
      () => resolveDynamicModel({ url: 'http://127.0.0.1:4096', password: 'tok' }),
      /unavailable/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('checkPublicAiRateLimit extracts viewer IP and returns 429 retryAfterSeconds', async () => {
  const originalFetch = globalThis.fetch;
  const prevTrust = process.env.TRUST_PROXY_HOPS;
  process.env.TRUST_PROXY_HOPS = '2';

  let capturedBody: Record<string, unknown> | null = null;
  let capturedSecret = '';
  try {
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body || '{}'));
      capturedSecret = (init?.headers as Record<string, string>)?.['x-internal-secret'] || '';
      return Response.json(
        {
          success: false,
          error: {
            code: 'RATE_LIMIT_429',
            details: { retryAfterSeconds: 60 },
          },
        },
        { status: 429 },
      );
    }) as typeof fetch;

    const headers = new Headers({
      'x-forwarded-for': '203.0.113.9, 198.51.100.77, 10.20.1.5',
    });
    const res = await checkPublicAiRateLimit(
      'session',
      headers,
      'http://127.0.0.1:4000',
      'top-secret',
    );
    assert.deepEqual(res, { allowed: false, retryAfterSeconds: 60 });
    assert.deepEqual(capturedBody, { bucket: 'session', clientIp: '198.51.100.77' });
    assert.equal(capturedSecret, 'top-secret');
  } finally {
    globalThis.fetch = originalFetch;
    if (prevTrust === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = prevTrust;
  }
});

test('verifyAdminBearer validates admin role against /api/v1/me', async () => {
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      assert.equal(String(input), 'http://127.0.0.1:4000/api/v1/me');
      const auth = (init?.headers as Record<string, string>)?.Authorization;
      if (auth === 'Bearer admin-jwt') {
        return Response.json({ success: true, data: { id: '1', role: 'admin' } });
      }
      if (auth === 'Bearer member-jwt') {
        return Response.json({ success: true, data: { id: '2', role: 'member' } });
      }
      return Response.json({ success: false }, { status: 401 });
    }) as typeof fetch;

    assert.equal(await verifyAdminBearer('Bearer admin-jwt', 'http://127.0.0.1:4000'), true);
    assert.equal(await verifyAdminBearer('Bearer member-jwt', 'http://127.0.0.1:4000'), false);
    assert.equal(await verifyAdminBearer(null, 'http://127.0.0.1:4000'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('extractViewerIp handles single XFF IP, CloudFront+ALB XFF, and x-real-ip', () => {
  const prevTrust = process.env.TRUST_PROXY_HOPS;
  process.env.TRUST_PROXY_HOPS = '2';
  try {
    assert.equal(
      extractViewerIp(new Headers({ 'x-forwarded-for': '198.51.100.77' })),
      '198.51.100.77',
    );
    assert.equal(
      extractViewerIp(new Headers({ 'x-forwarded-for': '203.0.113.9, 198.51.100.77, 10.20.1.5' })),
      '198.51.100.77',
    );
    assert.equal(
      extractViewerIp(new Headers({ 'x-real-ip': '203.0.113.42' })),
      '203.0.113.42',
    );
  } finally {
    if (prevTrust === undefined) delete process.env.TRUST_PROXY_HOPS;
    else process.env.TRUST_PROXY_HOPS = prevTrust;
  }
});

test('getOpenCodeServerToken caches SSM parameter and refreshes on forceRefresh', async () => {
  const prevToken = process.env.OPENCODE_SERVER_TOKEN;
  const prevParam = process.env.OPENCODE_TOKEN_SSM_PARAM;
  delete process.env.OPENCODE_SERVER_TOKEN;
  process.env.OPENCODE_TOKEN_SSM_PARAM = '/novelverse/opencode/server-token';
  let ssmCalls = 0;
  const mockSsm = {
    async send() {
      ssmCalls++;
      return { Parameter: { Value: `ssm-token-${ssmCalls}` } };
    },
  };
  try {
    const t1 = await getOpenCodeServerToken({ forceRefresh: true, ssmClient: mockSsm });
    const t2 = await getOpenCodeServerToken({ ssmClient: mockSsm });
    const t3 = await getOpenCodeServerToken({ forceRefresh: true, ssmClient: mockSsm });
    assert.equal(t1, 'ssm-token-1');
    assert.equal(t2, 'ssm-token-1');
    assert.equal(t3, 'ssm-token-2');
    assert.equal(ssmCalls, 2);
  } finally {
    if (prevToken !== undefined) process.env.OPENCODE_SERVER_TOKEN = prevToken;
    if (prevParam === undefined) delete process.env.OPENCODE_TOKEN_SSM_PARAM;
    else process.env.OPENCODE_TOKEN_SSM_PARAM = prevParam;
  }
});

test('getActiveModelConfig and setActiveModelConfig persist via SSM when configured', async () => {
  const prevParam = process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
  process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM = '/novelverse/opencode/active-model';
  let stored = '';
  const mockSsm = {
    async send(cmd: any) {
      if (cmd?.input?.Value !== undefined) {
        stored = cmd.input.Value;
        return {};
      }
      return { Parameter: { Value: stored || undefined } };
    },
  };
  try {
    const saved = await setActiveModelConfig(
      { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
      { ssmClient: mockSsm },
    );
    assert.deepEqual(saved, { providerID: 'openai', id: 'gpt-4o-mini', variant: '' });
    const loaded = await getActiveModelConfig({ forceRefresh: true, ssmClient: mockSsm });
    assert.deepEqual(loaded, { providerID: 'openai', id: 'gpt-4o-mini', variant: '' });
  } finally {
    if (prevParam === undefined) delete process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
    else process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM = prevParam;
  }
});

test('proxy route handler enforces admin auth, traversal, rate limit 429, 401 SSM refresh, and SSE stream', async (t) => {
  const originalFetch = globalThis.fetch;
  const prevEnv = {
    API_INTERNAL_BASE_URL: process.env.API_INTERNAL_BASE_URL,
    OPENCODE_INTERNAL_URL: process.env.OPENCODE_INTERNAL_URL,
    OPENCODE_SERVER_TOKEN: process.env.OPENCODE_SERVER_TOKEN,
    OPENCODE_TOKEN_SSM_PARAM: process.env.OPENCODE_TOKEN_SSM_PARAM,
    INTERNAL_PROXY_SECRET: process.env.INTERNAL_PROXY_SECRET,
  };
  process.env.API_INTERNAL_BASE_URL = 'http://backend.internal:4000';
  process.env.OPENCODE_INTERNAL_URL = 'http://opencode.internal:4096';
  delete process.env.OPENCODE_SERVER_TOKEN;
  process.env.OPENCODE_TOKEN_SSM_PARAM = '/novelverse/opencode/server-token';
  process.env.INTERNAL_PROXY_SECRET = 'internal-secret';

  let ssmVersion = 0;
  t.mock.method(SSMClient.prototype, 'send', async () => {
    ssmVersion++;
    return { Parameter: { Value: `rotated-secret-${ssmVersion}` } };
  });

  // Prime cache with stale token 'rotated-secret-1'
  await getOpenCodeServerToken({ forceRefresh: true });

  let rateLimited = false;
  let seenAuths: string[] = [];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = new Headers(init?.headers);
      if (url === 'http://backend.internal:4000/api/v1/me') {
        const auth = headers.get('authorization');
        if (auth === 'Bearer admin-jwt') {
          return Response.json({ success: true, data: { id: 'a1', role: 'admin' } });
        }
        if (auth === 'Bearer member-jwt') {
          return Response.json({ success: true, data: { id: 'm1', role: 'member' } });
        }
        return Response.json({ success: false }, { status: 401 });
      }
      if (url === 'http://backend.internal:4000/api/v1/internal/ai-rate-limit') {
        if (rateLimited) {
          return Response.json(
            { success: false, error: { code: 'RATE_LIMIT_429', details: { retryAfterSeconds: 45 } } },
            { status: 429 },
          );
        }
        return Response.json({ success: true, data: { allowed: true } });
      }
      if (url.startsWith('http://opencode.internal:4096/')) {
        const auth = headers.get('authorization') || '';
        seenAuths.push(auth);
        const expectedSecond = `Basic ${Buffer.from('opencode:rotated-secret-2', 'utf8').toString('base64')}`;
        if (auth !== expectedSecond) {
          return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (url.endsWith('/api/event')) {
          const stream = new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('data: {"type":"server.connected"}\n\n'));
              controller.close();
            },
          });
          return new Response(stream, {
            status: 200,
            headers: { 'Content-Type': 'text/event-stream' },
          });
        }
        if (url.endsWith('/api/integration/openai/connect/key')) {
          return new Response(null, { status: 204 });
        }
        return Response.json({ data: { ok: true } }, { status: 200 });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    // 1. /api/integration without Admin Bearer -> 403
    const unauthIntegration = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/integration'),
      { params: Promise.resolve({ path: ['api', 'integration'] }) },
    );
    assert.equal(unauthIntegration.status, 403);

    // 2. /api/integration with member Bearer -> 403
    const memberIntegration = await proxyRoute.POST(
      new Request('https://app.test/opencode/api/integration/openai/connect/key', {
        method: 'POST',
        headers: { Authorization: 'Bearer member-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'sk-test' }),
      }),
      { params: Promise.resolve({ path: ['api', 'integration', 'openai', 'connect', 'key'] }) },
    );
    assert.equal(memberIntegration.status, 403);

    // 3. /auth/connect/abc -> 403
    const pairingRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/auth/connect/abc'),
      { params: Promise.resolve({ path: ['auth', 'connect', 'abc'] }) },
    );
    assert.equal(pairingRes.status, 403);

    // 4. Path traversal -> 403
    const traversalRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/%2e%2e/integration'),
      { params: Promise.resolve({ path: ['api', 'integration'] }) },
    );
    assert.equal(traversalRes.status, 403);

    // 5. Upstream 401 triggers SSM force-refresh once and retries -> 200 + SSE streaming
    const sseRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/event'),
      { params: Promise.resolve({ path: ['api', 'event'] }) },
    );
    assert.equal(sseRes.status, 200);
    assert.equal(sseRes.headers.get('cache-control'), 'no-store');
    assert.equal(sseRes.headers.get('content-type'), 'text/event-stream');
    assert.match(await sseRes.text(), /server\.connected/);
    assert.equal(ssmVersion, 2);
    assert.equal(seenAuths.length, 2);

    // 6. Admin Bearer on /api/integration succeeds and does not leak Bearer token upstream
    const adminIntegration = await proxyRoute.POST(
      new Request('https://app.test/opencode/api/integration/openai/connect/key', {
        method: 'POST',
        headers: { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: 'sk-test' }),
      }),
      { params: Promise.resolve({ path: ['api', 'integration', 'openai', 'connect', 'key'] }) },
    );
    assert.equal(adminIntegration.status, 204);
    assert.ok(seenAuths.every((auth) => auth.startsWith('Basic ')));

    // 7. Rate limit 429 on POST /api/session and POST /api/session/s1/prompt
    rateLimited = true;
    const session429 = await proxyRoute.POST(
      new Request('https://app.test/opencode/api/session', { method: 'POST', body: '{}' }),
      { params: Promise.resolve({ path: ['api', 'session'] }) },
    );
    assert.equal(session429.status, 429);
    assert.equal(session429.headers.get('retry-after'), '45');

    const prompt429 = await proxyRoute.POST(
      new Request('https://app.test/opencode/api/session/s1/prompt', { method: 'POST', body: '{}' }),
      { params: Promise.resolve({ path: ['api', 'session', 's1', 'prompt'] }) },
    );
    assert.equal(prompt429.status, 429);
    assert.equal(prompt429.headers.get('retry-after'), '45');
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('active-model route handler supports public GET and Admin-gated PUT', async () => {
  const originalFetch = globalThis.fetch;
  const prevBase = process.env.API_INTERNAL_BASE_URL;
  const prevSsm = process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
  process.env.API_INTERNAL_BASE_URL = 'http://backend.internal:4000';
  delete process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'http://backend.internal:4000/api/v1/me') {
        const auth = new Headers(init?.headers).get('authorization');
        if (auth === 'Bearer admin-jwt') {
          return Response.json({ success: true, data: { id: 'a1', role: 'admin' } });
        }
        return Response.json({ success: true, data: { id: 'm1', role: 'member' } });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch;

    const initialGet = await activeModelRoute.GET();
    assert.equal(initialGet.status, 200);

    const forbiddenPut = await activeModelRoute.PUT(
      new Request('https://app.test/opencode/active-model', {
        method: 'PUT',
        headers: { Authorization: 'Bearer member-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerID: 'openai', id: 'gpt-4o-mini', variant: '' }),
      }),
    );
    assert.equal(forbiddenPut.status, 403);

    const adminPut = await activeModelRoute.PUT(
      new Request('https://app.test/opencode/active-model', {
        method: 'PUT',
        headers: { Authorization: 'Bearer admin-jwt', 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerID: 'openai', id: 'gpt-4o-mini', variant: '' }),
      }),
    );
    assert.equal(adminPut.status, 200);
    assert.deepEqual(await adminPut.json(), {
      data: { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
    });

    const updatedGet = await activeModelRoute.GET();
    assert.equal(updatedGet.status, 200);
    assert.deepEqual(await updatedGet.json(), {
      data: { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
    });
  } finally {
    globalThis.fetch = originalFetch;
    if (prevBase === undefined) delete process.env.API_INTERNAL_BASE_URL;
    else process.env.API_INTERNAL_BASE_URL = prevBase;
    if (prevSsm === undefined) delete process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM;
    else process.env.OPENCODE_ACTIVE_MODEL_SSM_PARAM = prevSsm;
  }
});

test('streamChapterTranslation accepts non-gpt-6-luna active model with empty variant and rejects drifted model', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();

  function runMockTranslation(transcriptModel: Record<string, unknown>) {
    let feed: ReadableStreamDefaultController<Uint8Array>;
    const full = '{"id":0,"text":"Xin chao"}\n';
    function emit(type: string, data: unknown) {
      feed.enqueue(encoder.encode(`data: ${JSON.stringify({ type, data })}\r\n\r\n`));
    }
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const pathname = new URL(String(input)).pathname;
      if (pathname.endsWith('/api/session') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        assert.deepEqual(body.model, { providerID: 'openai', id: 'gpt-4o-mini' });
        return Response.json({ data: { id: 'ses_tr_1' } });
      }
      if (pathname.endsWith('/api/event')) {
        return new Response(
          new ReadableStream({
            start(controller) {
              feed = controller;
              emit('server.connected', {});
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      if (pathname.endsWith('/prompt')) {
        emit('session.step.started', { sessionID: 'ses_tr_1', model: transcriptModel });
        emit('session.text.delta', { sessionID: 'ses_tr_1', assistantMessageID: 'm1', ordinal: 0, delta: full });
        emit('session.text.ended', { sessionID: 'ses_tr_1', assistantMessageID: 'm1', ordinal: 0, text: full });
        emit('session.execution.succeeded', { sessionID: 'ses_tr_1' });
        return Response.json({ data: { id: 'msg_u1' } });
      }
      if (pathname.endsWith('/message')) {
        return Response.json({
          data: [
            {
              type: 'assistant',
              time: { completed: 1 },
              finish: 'stop',
              model: transcriptModel,
              content: [{ type: 'text', text: full }],
            },
          ],
        });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    return streamChapterTranslation({
      connection: { url: '/opencode', password: '' },
      model: { providerID: 'openai', id: 'gpt-4o-mini', variant: '' },
      paragraphs: ['Hello'],
      language: 'Vietnamese',
      signal: new AbortController().signal,
      onParagraph: () => {},
    });
  }

  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: { location: { origin: string } } }).window = {
    location: { origin: 'https://d123.cloudfront.net' },
  };
  try {
    const ok = await runMockTranslation({ providerID: 'openai', id: 'gpt-4o-mini' });
    assert.deepEqual(ok, ['Xin chao']);

    await assert.rejects(
      () => runMockTranslation({ providerID: 'openai', id: 'different-model', variant: '' }),
      /unexpected translation model/i,
    );
  } finally {
    globalThis.fetch = originalFetch;
    if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('createStoryAdvisorController resolves non-gpt-6-luna model and matchesModel accepts empty variant', async () => {
  const originalFetch = globalThis.fetch;
  const encoder = new TextEncoder();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: { location: { origin: string } } }).window = {
    location: { origin: 'http://localhost:3000' },
  };

  let feed: ReadableStreamDefaultController<Uint8Array>;
  function emit(type: string, data: unknown) {
    feed.enqueue(encoder.encode(`data: ${JSON.stringify({ type, data })}\r\n\r\n`));
  }

  const promptModels: unknown[] = [];
  const catalog = [
    {
      key: 'novel:test-story',
      slug: 'test-story',
      title: 'Test Story',
      authors: [{ name: 'Author' }],
      genres: [{ slug: 'fantasy', name: 'Fantasy' }],
      tags: [{ id: 1, name: 'Magic' }],
      status: 'releasing',
      chapterCount: 100,
      isNsfw: false,
      description: 'A fantasy story.',
      language: 'en',
    },
  ];

  try {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const pathname = new URL(String(input)).pathname;
      if (pathname === '/opencode/active-model') {
        return new Response(null, { status: 404 });
      }
      if (pathname === '/opencode/api/model') {
        return Response.json({
          data: [{ providerID: 'openai', id: 'gpt-4o-mini', enabled: true, variants: [] }],
        });
      }
      if (pathname === '/opencode/api/event') {
        return new Response(
          new ReadableStream({
            start(controller) {
              feed = controller;
              emit('server.connected', {});
            },
          }),
          { headers: { 'Content-Type': 'text/event-stream' } },
        );
      }
      if (pathname === '/opencode/api/session' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        assert.deepEqual(body.model, { providerID: 'openai', id: 'gpt-4o-mini' });
        return Response.json({ data: { id: 'ses_adv_1' } });
      }
      if (pathname.endsWith('/prompt')) {
        const body = JSON.parse(String(init?.body || '{}'));
        promptModels.push(body.model);
        const intentJson = JSON.stringify({
          action: 'clarify',
          language: 'en',
          clarificationQuestion: 'Which sub-genre do you prefer?',
          filterPatch: {},
          unresolved: [],
        });
        emit('session.step.started', {
          sessionID: 'ses_adv_1',
          model: { providerID: 'openai', id: 'gpt-4o-mini' },
        });
        emit('session.text.delta', {
          sessionID: 'ses_adv_1',
          assistantMessageID: 'msg_a1',
          ordinal: 0,
          delta: intentJson,
        });
        emit('session.text.ended', {
          sessionID: 'ses_adv_1',
          assistantMessageID: 'msg_a1',
          ordinal: 0,
          text: intentJson,
        });
        emit('session.execution.succeeded', { sessionID: 'ses_adv_1' });
        return Response.json({ data: { id: 'msg_u1' } });
      }
      if (pathname.endsWith('/message')) {
        return Response.json({
          data: [
            {
              id: 'msg_a1',
              type: 'assistant',
              time: { completed: 1 },
              finish: 'stop',
              model: { providerID: 'openai', id: 'gpt-4o-mini' },
              content: [
                {
                  type: 'text',
                  text: JSON.stringify({
                    action: 'clarify',
                    language: 'en',
                    clarificationQuestion: 'Which sub-genre do you prefer?',
                    filterPatch: {},
                    unresolved: [],
                  }),
                },
              ],
            },
          ],
        });
      }
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const controller = createStoryAdvisorController({
      connection: { url: '/opencode', password: '' },
      catalog: catalog as any,
    });
    const res = await controller.send({
      input: 'Recommend something',
      history: [],
      filters: {
        genres: [],
        tags: [],
        excludedGenres: [],
        excludedTags: [],
        keywords: [],
        unresolved: [],
      },
      eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
      onRecord: () => {},
    });
    assert.equal(res.success, true);
    assert.equal(res.clarificationRequired, true);
    assert.deepEqual(promptModels, [{ providerID: 'openai', id: 'gpt-4o-mini' }]);
    await controller.dispose();
  } finally {
    globalThis.fetch = originalFetch;
    if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('proxy route returns 502 no-store on upstream/token errors, omits empty DELETE body, and blocks %252e traversal', async (t) => {
  const originalFetch = globalThis.fetch;
  const prevEnv = {
    OPENCODE_INTERNAL_URL: process.env.OPENCODE_INTERNAL_URL,
    OPENCODE_SERVER_TOKEN: process.env.OPENCODE_SERVER_TOKEN,
    OPENCODE_TOKEN_SSM_PARAM: process.env.OPENCODE_TOKEN_SSM_PARAM,
  };
  process.env.OPENCODE_INTERNAL_URL = 'http://opencode.internal:4096';

  try {
    // 1. Double-encoded traversal (%252e) is rejected with 403
    const doubleEncodedRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/session/%252e%252e/message'),
      { params: Promise.resolve({ path: ['api', 'session', '%252e%252e', 'message'] }) },
    );
    assert.equal(doubleEncodedRes.status, 403);
    assert.equal(doubleEncodedRes.headers.get('cache-control'), 'no-store');

    // 2. Empty DELETE forwards body: undefined instead of ArrayBuffer(0)
    process.env.OPENCODE_SERVER_TOKEN = 'static-test-token';
    delete process.env.OPENCODE_TOKEN_SSM_PARAM;
    let seenDeleteMethod = '';
    let seenDeleteBody: BodyInit | null | undefined = 'sentinel' as unknown as BodyInit;
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      seenDeleteMethod = init?.method || '';
      seenDeleteBody = init?.body;
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const delRes = await proxyRoute.DELETE(
      new Request('https://app.test/opencode/api/session/s1', { method: 'DELETE' }),
      { params: Promise.resolve({ path: ['api', 'session', 's1'] }) },
    );
    assert.equal(delRes.status, 204);
    assert.equal(seenDeleteMethod, 'DELETE');
    assert.equal(seenDeleteBody, undefined);

    // 3. Upstream fetch rejection returns 502 JSON with Cache-Control: no-store
    globalThis.fetch = (async () => {
      throw new TypeError('connect ECONNREFUSED');
    }) as typeof fetch;
    const fetchErrRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/info'),
      { params: Promise.resolve({ path: ['api', 'info'] }) },
    );
    assert.equal(fetchErrRes.status, 502);
    assert.equal(fetchErrRes.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await fetchErrRes.json(), {
      error: 'OpenCode engine is temporarily unavailable.',
    });

    // 4. getOpenCodeServerToken failure (via SSM error on initial load or 401 refresh) returns 502 no-store
    delete process.env.OPENCODE_SERVER_TOKEN;
    process.env.OPENCODE_TOKEN_SSM_PARAM = '/novelverse/opencode/server-token';
    t.mock.method(SSMClient.prototype, 'send', async () => {
      throw new Error('SSM parameter store unreachable');
    });
    globalThis.fetch = (async () => new Response(null, { status: 401 })) as typeof fetch;

    const ssmErrRes = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/info'),
      { params: Promise.resolve({ path: ['api', 'info'] }) },
    );
    assert.equal(ssmErrRes.status, 502);
    assert.equal(ssmErrRes.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await ssmErrRes.json(), {
      error: 'OpenCode engine is temporarily unavailable.',
    });
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('proxy route gates DELETE /api/credential/:id strictly to Admin and never exposes GET /api/credential', async () => {
  const originalFetch = globalThis.fetch;
  const prevEnv = {
    OPENCODE_SERVER_TOKEN: process.env.OPENCODE_SERVER_TOKEN,
    API_INTERNAL_BASE_URL: process.env.API_INTERNAL_BASE_URL,
  };
  process.env.OPENCODE_SERVER_TOKEN = 'test-server-secret';
  process.env.API_INTERNAL_BASE_URL = 'http://backend.internal:4000';

  const seenUpstreamCalls: Array<{ url: string; method: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === 'http://backend.internal:4000/api/v1/me') {
      const auth = (init?.headers as Record<string, string>)?.Authorization || '';
      if (auth === 'Bearer admin-jwt') {
        return Response.json({ id: 'u1', role: 'admin' }, { status: 200 });
      }
      return Response.json({ id: 'u2', role: 'member' }, { status: 200 });
    }
    seenUpstreamCalls.push({ url, method: init?.method || 'GET' });
    return new Response(null, { status: 204 });
  }) as typeof fetch;

  try {
    const getCredAdmin = await proxyRoute.GET(
      new Request('https://app.test/opencode/api/credential', {
        headers: { Authorization: 'Bearer admin-jwt' },
      }),
      { params: Promise.resolve({ path: ['api', 'credential'] }) },
    );
    assert.equal(getCredAdmin.status, 403);

    const delCredMember = await proxyRoute.DELETE(
      new Request('https://app.test/opencode/api/credential/cred_123', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer member-jwt' },
      }),
      { params: Promise.resolve({ path: ['api', 'credential', 'cred_123'] }) },
    );
    assert.equal(delCredMember.status, 403);

    const delCredAdmin = await proxyRoute.DELETE(
      new Request('https://app.test/opencode/api/credential/cred_123', {
        method: 'DELETE',
        headers: { Authorization: 'Bearer admin-jwt' },
      }),
      { params: Promise.resolve({ path: ['api', 'credential', 'cred_123'] }) },
    );
    assert.equal(delCredAdmin.status, 204);
    assert.equal(seenUpstreamCalls.length, 1);
    assert.equal(seenUpstreamCalls[0].method, 'DELETE');
    assert.ok(seenUpstreamCalls[0].url.endsWith('/api/credential/cred_123'));
  } finally {
    globalThis.fetch = originalFetch;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test('oauth-relay-proxy handles query & hash OAuth callbacks, verifies auth, and proxies SSE streams', async () => {
  const { createOAuthRelayProxy, validateCallbackUrl } = await import(
    pathToFileURL(path.resolve(frontendRoot, '..', 'infra', 'opencode', 'oauth-relay-proxy.mjs')).href
  );

  assert.throws(() => validateCallbackUrl('http://169.254.169.254:35433/latest'), /localhost/i);
  assert.throws(() => validateCallbackUrl('http://127.0.0.1:4097/api/info'), /port 4097/i);
  assert.throws(() => validateCallbackUrl('https://localhost:35433/callback'), /http/i);

  const mockOpenCode = http.createServer((req, res) => {
    if (req.url === '/api/integration') {
      if (req.headers.authorization !== 'Basic b3BlbmNvZGU6dGVzdC10b2tlbg==') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [] }));
      return;
    }
    if (req.url === '/api/event') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.end('data: {"type":"server.connected"}\n\n');
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const receivedCallbacks: Array<{ url?: string; host?: string; body?: unknown }> = [];
  const mockQueryPlugin = http.createServer((req, res) => {
    receivedCallbacks.push({ url: req.url, host: req.headers.host });
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<html><body>Authorization successful</body></html>');
  });

  const mockHashPlugin = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/auth/callback') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<script>var TOKEN_URL=new URL("/auth/token",window.location.origin).href;</script>');
      return;
    }
    if (req.method === 'POST' && req.url === '/auth/token') {
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        receivedCallbacks.push({
          url: req.url,
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((r) => mockOpenCode.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => mockQueryPlugin.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => mockHashPlugin.listen(0, '127.0.0.1', r));
  const upPort = (mockOpenCode.address() as { port: number }).port;
  const queryPluginPort = (mockQueryPlugin.address() as { port: number }).port;
  const hashPluginPort = (mockHashPlugin.address() as { port: number }).port;

  const relayProxy = createOAuthRelayProxy({ upstreamHost: '127.0.0.1', upstreamPort: upPort, listenPort: 0 });
  await new Promise<void>((r) => relayProxy.listen(0, '127.0.0.1', r));
  const proxyPort = (relayProxy.address() as { port: number }).port;
  const basicAuth = `Basic ${Buffer.from('opencode:test-token').toString('base64')}`;

  try {
    // 1. Unauthorized relay fails with 401
    const unauthRes = await fetch(`http://127.0.0.1:${proxyPort}/api/integration/_oauth-callback-relay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ callbackUrl: `http://127.0.0.1:${queryPluginPort}/auth/callback?code=ok` }),
    });
    assert.equal(unauthRes.status, 401);

    // 2. Query callback (?code=...) forwards with preserved Host header
    const queryRes = await fetch(`http://127.0.0.1:${proxyPort}/api/integration/_oauth-callback-relay`, {
      method: 'POST',
      headers: { Authorization: basicAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ callbackUrl: `http://localhost:${queryPluginPort}/auth/callback?code=c1&state=s1` }),
    });
    assert.equal(queryRes.status, 200);
    assert.deepEqual(receivedCallbacks[0], {
      url: '/auth/callback?code=c1&state=s1',
      host: `localhost:${queryPluginPort}`,
    });

    // 3. Implicit hash fragment (#access_token=...) triggers GET + automatic POST /auth/token
    const hashRes = await fetch(`http://127.0.0.1:${proxyPort}/api/integration/_oauth-callback-relay`, {
      method: 'POST',
      headers: { Authorization: basicAuth, 'Content-Type': 'application/json' },
      body: JSON.stringify({ callbackUrl: `http://127.0.0.1:${hashPluginPort}/auth/callback#access_token=tok1&state=st2` }),
    });
    assert.equal(hashRes.status, 200);
    assert.deepEqual(receivedCallbacks[1], {
      url: '/auth/token',
      body: { access_token: 'tok1', state: 'st2', expires_in: '0' },
    });

    // 4. Normal proxy passthrough preserves SSE
    const sseRes = await fetch(`http://127.0.0.1:${proxyPort}/api/event`);
    assert.equal(sseRes.status, 200);
    assert.match(await sseRes.text(), /server\.connected/);
  } finally {
    await Promise.all([
      new Promise<void>((r) => relayProxy.close(() => r())),
      new Promise<void>((r) => mockOpenCode.close(() => r())),
      new Promise<void>((r) => mockQueryPlugin.close(() => r())),
      new Promise<void>((r) => mockHashPlugin.close(() => r())),
    ]);
  }
});
