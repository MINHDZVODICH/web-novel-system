import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import {
  createPairingServer,
  createOAuthCallbackForwarder,
  buildComposeArgs,
  validatePairingUrl,
  validateOAuthRedirectUri,
  pairOpenCodeContainer,
  stopOpenCodeContainer,
  DEFAULT_COMPOSE_PATH,
  SERVICE_NAME,
  HELPER_IDENTITY,
  HELPER_VERSION,
  HELPER_BACKEND
} from './opencode-pair-helper.mjs';

test('buildComposeArgs constructs fixed argv and preserves paths with spaces and Unicode', () => {
  const unicodePath = 'F:\\Năm 3\\CC\\web-novel-system\\infra\\opencode\\compose.yaml';
  const args = buildComposeArgs(unicodePath, ['exec', '-T', '--workdir', '/workspace', 'opencode', 'opencode', 'pair', '--url', 'http://127.0.0.1:4096']);
  assert.deepEqual(args, [
    'compose',
    '--project-name',
    'novel-ai-engine',
    '--file',
    unicodePath,
    'exec',
    '-T',
    '--workdir',
    '/workspace',
    'opencode',
    'opencode',
    'pair',
    '--url',
    'http://127.0.0.1:4096'
  ]);
});

test('validatePairingUrl accepts only http://127.0.0.1:4096 origin and rejects any other', () => {
  const valid = 'http://127.0.0.1:4096/auth/connect/test-token-123';
  assert.equal(validatePairingUrl(valid), valid);

  // Rejects different port
  assert.throws(() => validatePairingUrl('http://127.0.0.1:28894/auth/connect/test-token'), /Pairing origin must be http:\/\/127\.0\.0\.1:4096/);
  // Rejects non-loopback
  assert.throws(() => validatePairingUrl('http://192.168.1.5:4096/auth/connect/test-token'), /Pairing origin must be http:\/\/127\.0\.0\.1:4096/);
  // Rejects invalid path
  assert.throws(() => validatePairingUrl('http://127.0.0.1:4096/other/path'), /Invalid pairing URL format/);
});

test('pairOpenCodeContainer handles daemon off, image not setup, and wrong origin cleanly', async () => {
  // Test daemon off simulation
  await assert.rejects(
    async () => {
      await pairOpenCodeContainer({
        runner: async () => {
          const err = new Error('error during connect: This error may indicate that the docker daemon is not running.');
          err.code = 1;
          throw err;
        }
      });
    },
    /Docker daemon is not running/
  );

  // Test image not setup simulation
  await assert.rejects(
    async () => {
      await pairOpenCodeContainer({
        runner: async () => {
          const err = new Error('pull access denied for novel-ai-engine-opencode, repository does not exist or may require authorization');
          err.code = 1;
          throw err;
        }
      });
    },
    /OpenCode container image is not prepared/
  );

  // Test wrong origin returned by container
  await assert.rejects(
    async () => {
      await pairOpenCodeContainer({
        runner: async (cmd, args) => {
          if (args.includes('up')) return { stdout: '', stderr: '' };
          return { stdout: 'http://127.0.0.1:9999/auth/connect/abc', stderr: '' };
        },
        waitReady: async () => {}
      });
    },
    /Pairing origin must be http:\/\/127\.0\.0\.1:4096/
  );
});

test('pairing server health endpoint returns current version and container backend', async () => {
  const server = createPairingServer({ pair: async () => 'http://127.0.0.1:4096/auth/connect/dummy' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const res = await fetch(`${base}/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.name, HELPER_IDENTITY);
    assert.equal(body.version, HELPER_VERSION);
    assert.equal(body.backend, 'container');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('Stop engine uses only the fixed service stop command and retains volumes', async () => {
  const calls=[];
  await stopOpenCodeContainer({runner:async (command,args)=>{calls.push([command,args]);}});
  assert.deepEqual(calls,[['docker',buildComposeArgs(DEFAULT_COMPOSE_PATH,['stop',SERVICE_NAME])]]);
});

test('stop endpoint requires trusted origin and custom header', async () => {
  let stops=0;
  const server=createPairingServer({stop:async()=>{stops++;}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url=`http://127.0.0.1:${server.address().port}/stop`;
  try {
    for(const origin of ['https://evil.test','http://127.0.0.1:3001']) {
      const r=await fetch(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'}});
      assert.notEqual(r.status,200);
    }
    assert.equal(stops,0);
    const r=await fetch(url,{method:'POST',headers:{Origin:'http://127.0.0.1:3001','Content-Type':'application/json','X-OpenCode-Pair':'1'}});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{stopped:true});assert.equal(stops,1);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('pairing server rejects untrusted origins and allows trusted origins', async () => {
  const server = createPairingServer({ pair: async () => 'http://127.0.0.1:4096/auth/connect/test-token' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const bad = await fetch(`${base}/pair`, {
      method: 'POST',
      headers: { Origin: 'https://evil.com', 'Content-Type': 'application/json' }
    });
    assert.equal(bad.status, 403);

    const good = await fetch(`${base}/pair`, {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:3001', 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' }
    });
    assert.equal(good.status, 200);
    assert.equal((await good.json()).pairingUrl, 'http://127.0.0.1:4096/auth/connect/test-token');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});

test('validateOAuthRedirectUri allows loopback /auth/* ports and rejects unsafe targets', () => {
  assert.deepEqual(validateOAuthRedirectUri('http://127.0.0.1:39497/auth/callback'), {
    port: 39497,
    pathname: '/auth/callback',
    hostname: '127.0.0.1'
  });
  assert.deepEqual(validateOAuthRedirectUri('http://localhost:1455/auth/callback'), {
    port: 1455,
    pathname: '/auth/callback',
    hostname: 'localhost'
  });

  for (const bad of [
    'https://127.0.0.1:39497/auth/callback',
    'http://evil.test:39497/auth/callback',
    'http://127.0.0.1:4096/auth/callback',
    'http://127.0.0.1:43127/auth/callback',
    'http://127.0.0.1:3001/auth/callback',
    'http://127.0.0.1/auth/callback',
    'http://127.0.0.1:39497/api/info',
    'http://127.0.0.1:39497/auth/../secret'
  ]) {
    assert.throws(() => validateOAuthRedirectUri(bad), /OAuth redirect URI/);
  }
});

test('pairing server forwards OAuth callback requests to container listener and stops cleanly', async () => {
  const seen = [];
  const targetServer = http.createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end('<html><body>Authorized</body></html>');
  });
  await new Promise(resolve => targetServer.listen(0, '127.0.0.1', resolve));
  const targetPort = targetServer.address().port;

  // Pick a free host port for the forwarder
  const probe = net.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const callbackPort = probe.address().port;
  await new Promise(resolve => probe.close(resolve));

  const forwarder = createOAuthCallbackForwarder({
    connectContainerTcp: requestedPort => {
      assert.equal(requestedPort, callbackPort);
      return net.connect(targetPort, '127.0.0.1');
    }
  });
  const server = createPairingServer({ oauthForwarder: forwarder });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    const startRes = await fetch(`${base}/oauth-callback`, {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:3001', 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      body: JSON.stringify({ redirectUri: `http://127.0.0.1:${callbackPort}/auth/callback` })
    });
    assert.equal(startRes.status, 200);
    assert.deepEqual(await startRes.json(), { port: callbackPort, pathname: '/auth/callback' });

    const faviconRes = await fetch(`http://127.0.0.1:${callbackPort}/favicon.ico`);
    assert.equal(faviconRes.status, 404);
    assert.equal(seen.length, 0);

    const cbRes = await fetch(`http://127.0.0.1:${callbackPort}/auth/callback?code=ac.test&state=st.1`);
    assert.equal(cbRes.status, 200);
    assert.match(await cbRes.text(), /Authorized/);
    assert.deepEqual(seen, ['/auth/callback?code=ac.test&state=st.1']);

    const stopRes = await fetch(`${base}/oauth-callback-stop`, {
      method: 'POST',
      headers: { Origin: 'http://127.0.0.1:3001', 'Content-Type': 'application/json', 'X-OpenCode-Pair': '1' },
      body: JSON.stringify({ port: callbackPort })
    });
    assert.equal(stopRes.status, 200);

    await assert.rejects(() => fetch(`http://127.0.0.1:${callbackPort}/auth/callback?code=again`));
  } finally {
    await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => targetServer.close(resolve));
  }
});
