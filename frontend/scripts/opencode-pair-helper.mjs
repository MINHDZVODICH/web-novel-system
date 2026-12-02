import http, { createServer } from 'node:http';
import { execFile, spawn } from 'node:child_process';
import { Duplex } from 'node:stream';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

const run = promisify(execFile);

export const HELPER_IDENTITY = 'web-novel-opencode-pair-helper';
export const HELPER_VERSION = 4;
export const HELPER_BACKEND = 'container';

export const DEFAULT_COMPOSE_PATH = fileURLToPath(new URL('../../infra/opencode/compose.yaml', import.meta.url));
export const PROJECT_NAME = 'novel-ai-engine';
export const SERVICE_NAME = 'opencode';
export const CONTAINER_URL = 'http://127.0.0.1:4096';

const origins = new Set(['http://127.0.0.1:3001', 'http://localhost:3001']);
const RESERVED_CALLBACK_PORTS = new Set([3001, 4000, 4096, 5432, 5433, 43127]);
const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

export function buildComposeArgs(composePath, subCommandAndArgs) {
  return [
    'compose',
    '--project-name',
    PROJECT_NAME,
    '--file',
    composePath,
    ...subCommandAndArgs
  ];
}

export function validatePairingUrl(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl).trim());
  } catch {
    throw new Error('Invalid pairing URL format.');
  }
  if (url.origin !== CONTAINER_URL) {
    throw new Error(`Pairing origin must be ${CONTAINER_URL} (got ${url.origin}).`);
  }
  if (!/^\/auth\/connect\/[\w-]+$/.test(url.pathname)) {
    throw new Error('Invalid pairing URL format.');
  }
  return url.href;
}

export async function waitContainerReady(url = CONTAINER_URL, timeoutMs = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok || res.status === 401 || res.status === 200) {
        return true;
      }
    } catch {
      // Container not accepting connections yet
    }
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error('OpenCode container failed to start within timeout.');
}

export async function pairOpenCodeContainer({
  composePath = DEFAULT_COMPOSE_PATH,
  runner,
  waitReady
} = {}) {
  const execute = runner || (async (cmd, args) => run(cmd, args, {
    windowsHide: true,
    timeout: 35000,
    maxBuffer: 32768,
    encoding: 'utf8'
  }));
  const readyCheck = waitReady || (() => waitContainerReady(CONTAINER_URL, 60000));

  // 1. Ensure existing image is running without pull/build
  try {
    await execute('docker', buildComposeArgs(composePath, [
      'up',
      '-d',
      '--no-build',
      '--pull',
      'never',
      SERVICE_NAME
    ]));
  } catch (err) {
    const msg = (err.message || '') + ' ' + (err.stderr || '') + ' ' + (err.stdout || '');
    if (/daemon is not running|connect: This error may indicate/i.test(msg)) {
      throw new Error('Docker daemon is not running. Please start Docker Desktop and retry.');
    }
    if (/pull access denied|not found|no such image|does not exist/i.test(msg)) {
      throw new Error('OpenCode container image is not prepared. Run npm run ai:setup first.');
    }
    throw new Error('Unable to start OpenCode container service.');
  }

  // 2. Wait until container is listening
  await readyCheck();

  // 3. Exec opencode pair inside container
  let output;
  try {
    output = await execute('docker', buildComposeArgs(composePath, [
      'exec',
      '-T',
      '--workdir',
      '/workspace',
      SERVICE_NAME,
      'opencode',
      'pair',
      '--url',
      CONTAINER_URL
    ]));
  } catch (err) {
    const msg = (err.message || '') + ' ' + (err.stderr || '') + ' ' + (err.stdout || '');
    if (/daemon is not running|connect: This error may indicate/i.test(msg)) {
      throw new Error('Docker daemon is not running. Please start Docker Desktop and retry.');
    }
    throw new Error('Unable to execute pairing inside OpenCode container.');
  }

  const combined = (output.stdout || '') + '\n' + (output.stderr || '');
  const match = combined.match(/http:\/\/(?:127\.0\.0\.1|localhost):\d+\/auth\/connect\/[\w-]+/);
  if (!match) {
    throw new Error('OpenCode did not return a local pairing link.');
  }
  return validatePairingUrl(match[0]);
}

export async function stopOpenCodeContainer({ composePath = DEFAULT_COMPOSE_PATH, runner = run } = {}) {
  try {
    await runner('docker', buildComposeArgs(composePath, ['stop', SERVICE_NAME]), {
      windowsHide: true, timeout: 35000, maxBuffer: 32768, encoding: 'utf8'
    });
  } catch {
    throw new Error('Unable to stop OpenCode container. Check Docker Desktop and try again.');
  }
}

export function validateOAuthRedirectUri(rawUrl) {
  let url;
  try {
    url = new URL(String(rawUrl ?? '').trim());
  } catch {
    throw new Error('Invalid OAuth redirect URI.');
  }
  if (url.protocol !== 'http:' || url.username || url.password) {
    throw new Error('OAuth redirect URI must use plain http without credentials.');
  }
  if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
    throw new Error('OAuth redirect URI must target loopback.');
  }
  const port = Number(url.port);
  if (!url.port || !Number.isInteger(port) || port < 1024 || port > 65535 || RESERVED_CALLBACK_PORTS.has(port)) {
    throw new Error('OAuth redirect URI has an invalid or reserved port.');
  }
  if (!/^\/auth\/[\w/-]+$/.test(url.pathname) || url.pathname.includes('..')) {
    throw new Error('OAuth redirect URI path is not allowed.');
  }
  return { port, pathname: url.pathname, hostname: url.hostname };
}

export function createContainerTcpConnector({ composePath = DEFAULT_COMPOSE_PATH } = {}) {
  return function connectContainerTcp(port) {
    const child = spawn(
      'docker',
      buildComposeArgs(composePath, ['exec', '-T', SERVICE_NAME, 'nc', '-n', '-w', '15', '127.0.0.1', String(port)]),
      { windowsHide: true }
    );
    let closed = false;
    const socket = new Duplex({
      read() {},
      write(chunk, encoding, callback) {
        if (child.stdin.writable) {
          child.stdin.write(chunk, encoding, callback);
        } else {
          callback(new Error('Container stream closed.'));
        }
      },
      final(callback) {
        child.stdin.end(callback);
      },
      destroy(err, callback) {
        if (!closed) {
          closed = true;
          child.kill();
        }
        callback(err);
      }
    });
    socket.setTimeout = () => socket;
    socket.setNoDelay = () => socket;
    socket.setKeepAlive = () => socket;
    child.stdout.on('data', chunk => socket.push(chunk));
    child.stdout.on('end', () => socket.push(null));
    child.on('error', err => socket.destroy(err));
    child.on('close', () => {
      closed = true;
    });
    return socket;
  };
}

function listenHttpServer(server, port, host) {
  return new Promise((resolve, reject) => {
    const onError = err => {
      server.off('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

function readRequestBuffer(req, limitBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > limitBytes) {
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

async function readJsonBody(req, { allowEmpty = false } = {}) {
  const raw = (await readRequestBuffer(req, 8192)).toString('utf8').trim();
  if (!raw) {
    if (allowEmpty) return {};
    throw Object.assign(new Error('Missing JSON body.'), { statusCode: 400 });
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw Object.assign(new Error('Invalid JSON body.'), { statusCode: 400 });
  }
}

export function createOAuthCallbackForwarder({
  composePath = DEFAULT_COMPOSE_PATH,
  connectContainerTcp,
  ttlMs = 600000
} = {}) {
  const connect = connectContainerTcp || createContainerTcpConnector({ composePath });
  const active = new Map();

  async function stopPort(port) {
    const entry = active.get(port);
    if (!entry) return;
    active.delete(port);
    clearTimeout(entry.timer);
    await Promise.all(entry.servers.map(s => new Promise(resolve => s.close(resolve))));
  }

  async function stopAll() {
    await Promise.all([...active.keys()].map(port => stopPort(port)));
  }

  async function start(rawRedirectUri) {
    const { port, pathname, hostname } = validateOAuthRedirectUri(rawRedirectUri);
    await stopPort(port);

    const handler = async (req, res) => {
      let reqUrl;
      try {
        reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Bad request');
        return;
      }
      if (!['GET', 'POST'].includes(req.method || '') || reqUrl.pathname !== pathname) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      let body = Buffer.alloc(0);
      if (req.method === 'POST') {
        try {
          body = await readRequestBuffer(req, 65536);
        } catch (err) {
          res.writeHead(err.statusCode || 400, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end(err.message);
          return;
        }
      }

      const headers = {
        host: `${hostname}:${port}`,
        connection: 'close'
      };
      for (const name of ['accept', 'accept-language', 'user-agent', 'content-type']) {
        if (typeof req.headers[name] === 'string') headers[name] = req.headers[name];
      }
      if (body.length > 0) headers['content-length'] = String(body.length);

      const agent = new http.Agent({ keepAlive: false });
      agent.createConnection = () => connect(port);

      const proxyReq = http.request(
        {
          agent,
          host: '127.0.0.1',
          port,
          path: reqUrl.pathname + reqUrl.search,
          method: req.method,
          headers
        },
        proxyRes => {
          const responseHeaders = {};
          for (const [key, value] of Object.entries(proxyRes.headers)) {
            if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase()) && value !== undefined) {
              responseHeaders[key] = value;
            }
          }
          res.writeHead(proxyRes.statusCode || 502, responseHeaders);
          proxyRes.pipe(res);
        }
      );

      proxyReq.setTimeout(15000, () => {
        proxyReq.destroy(new Error('Timed out waiting for OpenCode OAuth callback listener.'));
      });
      proxyReq.on('close', () => {
        agent.destroy();
      });
      proxyReq.on('error', () => {
        if (!res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Unable to reach OpenCode OAuth callback listener inside the container.');
        } else {
          res.destroy();
        }
      });

      if (body.length > 0) proxyReq.write(body);
      proxyReq.end();
    };

    const servers = [];
    const primary = createServer(handler);
    try {
      await listenHttpServer(primary, port, '127.0.0.1');
      servers.push(primary);
    } catch (error) {
      if (error.code === 'EADDRINUSE') {
        throw new Error(`OAuth callback port ${port} is already in use on this machine.`);
      }
      throw new Error(`Unable to bind OAuth callback port ${port}: ${error.message}`);
    }

    if (hostname === 'localhost') {
      const ipv6 = createServer(handler);
      try {
        await listenHttpServer(ipv6, port, '::1');
        servers.push(ipv6);
      } catch {
        // IPv6 loopback is best-effort alongside 127.0.0.1
      }
    }

    const timer = setTimeout(() => {
      void stopPort(port);
    }, ttlMs);
    timer.unref?.();

    active.set(port, { servers, timer });
    return { port, pathname };
  }

  return { start, stopPort, stopAll };
}

export function createPairingServer({
  pair = pairOpenCodeContainer,
  stop = stopOpenCodeContainer,
  oauthForwarder = createOAuthCallbackForwarder()
} = {}) {
  let busy = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const send = (status, body) => {
      res.writeHead(status);
      res.end(JSON.stringify(body));
    };

    if (!/^(?:127\.0\.0\.1|localhost):\d+$/.test(req.headers.host || '')) {
      return send(403, { error: 'Invalid host.' });
    }

    if (req.url === '/health' && req.method === 'GET') {
      return send(200, {
        name: HELPER_IDENTITY,
        version: HELPER_VERSION,
        backend: HELPER_BACKEND
      });
    }

    const origin = req.headers.origin;
    if (!origins.has(origin)) {
      return send(403, { error: 'Origin is not allowed.' });
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods', 'POST');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-OpenCode-Pair');
      res.writeHead(204);
      return res.end();
    }

    if (!['/pair', '/start', '/stop', '/oauth-callback', '/oauth-callback-stop'].includes(req.url)) {
      return send(404, { error: 'Not found.' });
    }
    if (req.method !== 'POST') {
      return send(405, { error: 'Use POST.' });
    }
    if (req.headers['x-opencode-pair'] !== '1' || !req.headers['content-type']?.startsWith('application/json')) {
      return send(400, { error: 'Invalid pairing request.' });
    }

    if (req.url === '/oauth-callback') {
      let body;
      try {
        body = await readJsonBody(req);
        if (typeof body?.redirectUri !== 'string') {
          return send(400, { error: 'Missing redirectUri.' });
        }
        validateOAuthRedirectUri(body.redirectUri);
      } catch (error) {
        return send(error.statusCode || 400, { error: error.message });
      }
      try {
        const result = await oauthForwarder.start(body.redirectUri);
        return send(200, result);
      } catch (error) {
        return send(503, { error: error.message || 'Unable to start OAuth callback forwarder.' });
      }
    }

    if (req.url === '/oauth-callback-stop') {
      try {
        const body = await readJsonBody(req, { allowEmpty: true });
        if (body?.port !== undefined) {
          const port = Number(body.port);
          if (!Number.isInteger(port) || port < 1024 || port > 65535) {
            return send(400, { error: 'Invalid port.' });
          }
          await oauthForwarder.stopPort(port);
        } else {
          await oauthForwarder.stopAll();
        }
        return send(200, { stopped: true });
      } catch (error) {
        return send(error.statusCode || 400, { error: error.message });
      }
    }

    if (busy) {
      return send(409, { error: 'An engine operation is already running. Please wait.' });
    }

    busy = true;
    try {
      if (req.url === '/stop') {
        await stop();
        send(200, { stopped: true });
      } else {
        const pairingUrl = await pair();
        send(200, { pairingUrl });
      }
    } catch (error) {
      send(503, { error: error.message || 'Unable to complete pairing with OpenCode container.' });
    } finally {
      busy = false;
    }
  });
  server.on('close', () => {
    void oauthForwarder.stopAll();
  });
  return server;
}

export async function startPairingHelper() {
  const server = createPairingServer();
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(43127, '127.0.0.1', resolve);
    });
    return server;
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    const response = await fetch('http://127.0.0.1:43127/health', { signal: AbortSignal.timeout(2000) });
    const health = await response.json();
    if (health.name !== HELPER_IDENTITY) {
      throw new Error('Pairing helper port 43127 is occupied by another application.');
    }
    if (health.version !== HELPER_VERSION || health.backend !== HELPER_BACKEND) {
      throw new Error('An outdated OpenCode pairing helper is occupying port 43127. Please restart it.');
    }
    return null;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  startPairingHelper()
    .then(server => {
      console.log(server ? 'OpenCode pairing helper listening on 127.0.0.1:43127 (backend: container).' : 'OpenCode pairing helper is already running (backend: container).');
    })
    .catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
}
