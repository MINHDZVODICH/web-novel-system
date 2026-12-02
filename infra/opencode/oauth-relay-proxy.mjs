#!/usr/bin/env node
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_RELAY_BODY_BYTES = 32 * 1024;
const CALLBACK_TIMEOUT_MS = 15_000;
const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

export function validateCallbackUrl(
  rawUrl,
  { listenPort = 4096, upstreamPort = 4097 } = {},
) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw Object.assign(new Error('Enter the full OAuth callback URL from your browser.'), {
      statusCode: 400,
    });
  }
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw Object.assign(new Error('Callback URL must be a valid http://localhost or http://127.0.0.1 URL.'), {
      statusCode: 400,
    });
  }
  if (parsed.protocol !== 'http:') {
    throw Object.assign(new Error('Callback URL must use http:// on localhost or 127.0.0.1.'), {
      statusCode: 400,
    });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error('Callback URL must not include credentials.'), {
      statusCode: 400,
    });
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw Object.assign(new Error('Callback URL must target localhost or 127.0.0.1.'), {
      statusCode: 400,
    });
  }
  const port = Number(parsed.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Object.assign(new Error('Callback URL must include the ephemeral port shown in the browser URL.'), {
      statusCode: 400,
    });
  }
  if (port === listenPort || port === upstreamPort) {
    throw Object.assign(new Error(`Callback URL cannot target port ${port}.`), {
      statusCode: 400,
    });
  }
  return {
    parsed,
    port,
    hostname: parsed.hostname.toLowerCase(),
    hostHeader: parsed.host,
    pathAndQuery: `${parsed.pathname || '/'}${parsed.search || ''}`,
  };
}

export function extractHashTokenPath(html) {
  if (typeof html !== 'string' || !html) return null;
  const originUrlMatch = html.match(/new\s+URL\(\s*(["'])(\/[^"'\s]+)\1\s*,\s*window\.location\.origin\s*\)/);
  const fetchMatch = html.match(/fetch\(\s*(["'])(\/[^"'\s]+)\1/);
  const candidate = originUrlMatch?.[2] || fetchMatch?.[2] || '';
  if (!candidate.startsWith('/') || candidate.startsWith('//') || candidate.includes('@')) {
    return null;
  }
  return candidate;
}

export function buildHashTokenPayload(parsedUrl) {
  const hashParams = new URLSearchParams((parsedUrl.hash || '').replace(/^#/, ''));
  const searchParams = parsedUrl.searchParams;
  const err = hashParams.get('error') || searchParams.get('error');
  const errDesc = hashParams.get('error_description') || searchParams.get('error_description');
  if (err) {
    return { error: err, error_description: errDesc || '' };
  }
  const payload = {};
  for (const [k, v] of hashParams.entries()) {
    payload[k] = v;
  }
  if (typeof payload.access_token === 'string' && !Object.hasOwn(payload, 'expires_in')) {
    payload.expires_in = '0';
  }
  return payload;
}

function readBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(Object.assign(new Error('Request body too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function cleanUpstreamMessage(rawText) {
  if (!rawText) return '';
  try {
    const parsed = JSON.parse(rawText);
    const msg =
      typeof parsed?.error === 'string'
        ? parsed.error
        : typeof parsed?.error?.message === 'string'
          ? parsed.error.message
          : typeof parsed?.message === 'string'
            ? parsed.message
            : '';
    if (msg) return msg.slice(0, 240);
  } catch {
    // plain text or HTML
  }
  const text = rawText
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 240);
}

function singleLoopbackHttpRequest({ targetHost, port, method, path: reqPath, headers, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: targetHost,
        port,
        method,
        path: reqPath,
        headers,
      },
      (res) => {
        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total <= 128 * 1024) chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            status: res.statusCode || 502,
            headers: res.headers,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.setTimeout(CALLBACK_TIMEOUT_MS, () => {
      req.destroy(new Error('Timed out waiting for OpenCode OAuth callback listener.'));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

async function loopbackRequestWithDualStackFallback({
  hostname,
  port,
  method,
  path: reqPath,
  headers,
  body,
}) {
  const candidates =
    hostname === '::1' || hostname === '[::1]'
      ? ['::1', '127.0.0.1']
      : ['127.0.0.1', '::1'];
  let lastError;
  for (const targetHost of candidates) {
    try {
      return await singleLoopbackHttpRequest({
        targetHost,
        port,
        method,
        path: reqPath,
        headers,
        body,
      });
    } catch (err) {
      lastError = err;
      const code = err && typeof err === 'object' ? err.code : '';
      if (code === 'ECONNREFUSED' || code === 'EADDRNOTAVAIL') {
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function forwardHeaders(rawHeaders) {
  const out = {};
  for (const [key, value] of Object.entries(rawHeaders)) {
    if (!key || value === undefined) continue;
    if (HOP_BY_HOP.has(key.toLowerCase())) continue;
    out[key] = value;
  }
  return out;
}

export function createOAuthRelayProxy({
  upstreamHost = '127.0.0.1',
  upstreamPort = 4097,
  listenPort = 4096,
} = {}) {
  async function verifyCallerAuthorized(authHeader) {
    if (!authHeader) return false;
    try {
      const res = await singleLoopbackHttpRequest({
        targetHost: upstreamHost,
        port: upstreamPort,
        method: 'GET',
        path: '/api/integration',
        headers: {
          Accept: 'application/json',
          Authorization: authHeader,
        },
      });
      return res.status === 200;
    } catch {
      return false;
    }
  }

  async function handleOAuthRelay(req, res) {
    const authorized = await verifyCallerAuthorized(req.headers.authorization);
    if (!authorized) {
      sendJson(res, 401, { error: 'Unauthorized OpenCode OAuth relay request.' });
      return;
    }

    let bodyRaw;
    try {
      bodyRaw = (await readBuffer(req, MAX_RELAY_BODY_BYTES)).toString('utf8');
    } catch (err) {
      sendJson(res, err?.statusCode || 400, { error: err?.message || 'Invalid request body.' });
      return;
    }

    let bodyJson;
    try {
      bodyJson = bodyRaw ? JSON.parse(bodyRaw) : {};
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON body.' });
      return;
    }

    let validated;
    try {
      validated = validateCallbackUrl(bodyJson?.callbackUrl, { listenPort, upstreamPort });
    } catch (err) {
      sendJson(res, err?.statusCode || 400, { error: err?.message || 'Invalid callback URL.' });
      return;
    }

    try {
      const callbackRes = await loopbackRequestWithDualStackFallback({
        hostname: validated.hostname,
        port: validated.port,
        method: 'GET',
        path: validated.pathAndQuery,
        headers: {
          Host: validated.hostHeader,
          Accept: 'text/html,application/json,*/*',
          Connection: 'close',
        },
      });

      if (callbackRes.status >= 400) {
        sendJson(res, 400, {
          error:
            cleanUpstreamMessage(callbackRes.text) ||
            `Provider callback was rejected (${callbackRes.status}).`,
        });
        return;
      }

      const contentType = String(callbackRes.headers['content-type'] || '');
      if (
        validated.parsed.hash.length > 1 &&
        callbackRes.status === 200 &&
        contentType.includes('text/html')
      ) {
        const tokenPath = extractHashTokenPath(callbackRes.text);
        if (tokenPath) {
          const hashPayload = JSON.stringify(buildHashTokenPayload(validated.parsed));
          const tokenRes = await loopbackRequestWithDualStackFallback({
            hostname: validated.hostname,
            port: validated.port,
            method: 'POST',
            path: tokenPath,
            headers: {
              Host: validated.hostHeader,
              'Content-Type': 'application/json',
              'Content-Length': String(Buffer.byteLength(hashPayload)),
              Accept: 'application/json',
              Connection: 'close',
            },
            body: hashPayload,
          });
          if (tokenRes.status >= 400) {
            sendJson(res, 400, {
              error:
                cleanUpstreamMessage(tokenRes.text) ||
                `OAuth token callback was rejected (${tokenRes.status}).`,
            });
            return;
          }
          sendJson(res, 200, { ok: true, status: tokenRes.status });
          return;
        }
      }

      sendJson(res, 200, { ok: true, status: callbackRes.status });
    } catch (err) {
      const code = err && typeof err === 'object' ? err.code : '';
      if (code === 'ECONNREFUSED') {
        sendJson(res, 409, {
          error: `OpenCode is not listening for an OAuth callback on port ${validated.port}. Start Connect provider again and paste the new redirect URL.`,
        });
        return;
      }
      sendJson(res, 502, {
        error: err instanceof Error ? err.message : 'Unable to forward OAuth callback to OpenCode.',
      });
    }
  }

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${listenPort}`);
    if (req.method === 'POST' && reqUrl.pathname === '/api/integration/_oauth-callback-relay') {
      void handleOAuthRelay(req, res);
      return;
    }

    const upReq = http.request(
      {
        host: upstreamHost,
        port: upstreamPort,
        method: req.method,
        path: req.url || '/',
        headers: forwardHeaders(req.headers),
      },
      (upRes) => {
        res.writeHead(upRes.statusCode || 502, upRes.statusMessage, upRes.headers);
        upRes.on('error', () => {
          if (!res.destroyed) res.destroy();
        });
        upRes.pipe(res);
      },
    );
    upReq.setTimeout(0);
    res.on('close', () => {
      if (!res.writableEnded && !upReq.destroyed) upReq.destroy();
    });
    upReq.on('error', () => {
      if (!res.headersSent) {
        sendJson(res, 502, { error: 'OpenCode upstream is unavailable.' });
      } else {
        res.destroy();
      }
    });
    req.pipe(upReq);
  });

  server.on('upgrade', (req, socket, head) => {
    const upSocket = net.connect(upstreamPort, upstreamHost, () => {
      const lines = [`${req.method} ${req.url} HTTP/${req.httpVersion}`];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      upSocket.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head?.length) upSocket.write(head);
      socket.pipe(upSocket).pipe(socket);
    });
    upSocket.on('error', () => socket.destroy());
    socket.on('error', () => upSocket.destroy());
  });

  return server;
}

const isEntrypoint =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);

if (isEntrypoint) {
  const listenHost = process.env.OPENCODE_RELAY_LISTEN_HOST || '0.0.0.0';
  const listenPort = Number(process.env.OPENCODE_RELAY_LISTEN_PORT || 4096);
  const upstreamHost = process.env.OPENCODE_RELAY_UPSTREAM_HOST || '127.0.0.1';
  const upstreamPort = Number(process.env.OPENCODE_RELAY_UPSTREAM_PORT || 4097);

  const server = createOAuthRelayProxy({ upstreamHost, upstreamPort, listenPort });
  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  server.listen(listenPort, listenHost, () => {
    console.log(
      `[opencode-oauth-relay] Listening on http://${listenHost}:${listenPort} -> http://${upstreamHost}:${upstreamPort}`,
    );
  });
}
