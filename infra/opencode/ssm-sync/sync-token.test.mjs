import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PutParameterCommand } from '@aws-sdk/client-ssm';
import { createTokenSyncer, syncTokenFileOnce } from './sync-token.mjs';

test('syncTokenFileOnce skips missing or empty token file without calling SSM', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssm-sync-empty-'));
  try {
    const missingPath = path.join(dir, 'missing.txt');
    const emptyPath = path.join(dir, 'empty.txt');
    await fs.writeFile(emptyPath, '   \n\t  ', 'utf8');

    const sent = [];
    const ssmClient = {
      send: async (cmd) => {
        sent.push(cmd);
        return {};
      },
    };

    const resMissing = await syncTokenFileOnce({
      tokenFilePath: missingPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      lastHash: null,
      logger: { log() {}, error() {} },
    });
    assert.equal(resMissing.synced, false);
    assert.equal(resMissing.skipped, true);
    assert.equal(resMissing.hash, null);

    const resEmpty = await syncTokenFileOnce({
      tokenFilePath: emptyPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      lastHash: 'prev-hash',
      logger: { log() {}, error() {} },
    });
    assert.equal(resEmpty.synced, false);
    assert.equal(resEmpty.skipped, true);
    assert.equal(resEmpty.hash, 'prev-hash');
    assert.equal(sent.length, 0);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('syncTokenFileOnce puts SecureString on initial token and changes, skips unchanged hash, and never logs raw token', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssm-sync-put-'));
  try {
    const tokenPath = path.join(dir, 'server-token.txt');
    const secretA = 'tok-super-secret-alpha-12345';
    const secretB = 'tok-super-secret-beta-67890';
    await fs.writeFile(tokenPath, `${secretA}\n`, 'utf8');

    const sent = [];
    const logs = [];
    const errors = [];
    const ssmClient = {
      send: async (cmd) => {
        sent.push(cmd);
        return { Version: sent.length };
      },
    };
    const logger = {
      log: (msg) => logs.push(String(msg)),
      error: (msg) => errors.push(String(msg)),
    };

    const first = await syncTokenFileOnce({
      tokenFilePath: tokenPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      lastHash: null,
      logger,
    });
    assert.equal(first.synced, true);
    assert.equal(typeof first.hash, 'string');
    assert.equal(sent.length, 1);
    assert.ok(sent[0] instanceof PutParameterCommand);
    assert.deepEqual(sent[0].input, {
      Name: '/novelverse/opencode/token',
      Value: secretA,
      Type: 'SecureString',
      Overwrite: true,
    });

    // Unchanged file skips SSM call
    const second = await syncTokenFileOnce({
      tokenFilePath: tokenPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      lastHash: first.hash,
      logger,
    });
    assert.equal(second.synced, false);
    assert.equal(second.skipped, true);
    assert.equal(second.hash, first.hash);
    assert.equal(sent.length, 1);

    // Updated token triggers new PutParameterCommand
    await fs.writeFile(tokenPath, secretB, 'utf8');
    const third = await syncTokenFileOnce({
      tokenFilePath: tokenPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      lastHash: second.hash,
      logger,
    });
    assert.equal(third.synced, true);
    assert.notEqual(third.hash, first.hash);
    assert.equal(sent.length, 2);
    assert.equal(sent[1].input.Value, secretB);

    const allLogs = [...logs, ...errors].join('\n');
    assert.equal(allLogs.includes(secretA), false);
    assert.equal(allLogs.includes(secretB), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('createTokenSyncer handles transient SSM errors without crashing and stops cleanly', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssm-sync-loop-'));
  try {
    const tokenPath = path.join(dir, 'server-token.txt');
    const secret = 'tok-transient-retry-secret';
    await fs.writeFile(tokenPath, secret, 'utf8');

    let calls = 0;
    const errors = [];
    const logs = [];
    const ssmClient = {
      send: async (cmd) => {
        calls += 1;
        if (calls === 1) {
          const err = new Error('ThrottlingException: Rate exceeded');
          err.name = 'ThrottlingException';
          throw err;
        }
        return { Version: 2, cmd };
      },
    };

    const syncer = createTokenSyncer({
      tokenFilePath: tokenPath,
      ssmParamName: '/novelverse/opencode/token',
      ssmClient,
      intervalMs: 25,
      logger: {
        log: (msg) => logs.push(String(msg)),
        error: (msg) => errors.push(String(msg)),
      },
    });

    await syncer.start();
    // Wait long enough for at least one retry tick
    await new Promise((r) => setTimeout(r, 80));
    await syncer.stop();

    assert.ok(calls >= 2, `Expected retry after transient error, got calls=${calls}`);
    assert.equal(errors.length, 1);
    assert.match(errors[0], /ThrottlingException/);

    const callsAtStop = calls;
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(calls, callsAtStop, 'Syncer must not run ticks after stop()');

    const allLogs = [...logs, ...errors].join('\n');
    assert.equal(allLogs.includes(secret), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('CLI subprocess stays alive polling missing token file until stopped', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ssm-sync-cli-'));
  const scriptPath = fileURLToPath(new URL('./sync-token.mjs', import.meta.url));
  const child = spawn(process.execPath, [scriptPath], {
    env: {
      ...process.env,
      TOKEN_FILE_PATH: path.join(dir, 'missing-token.txt'),
      OPENCODE_TOKEN_SSM_PARAM: '/test/param',
      SYNC_INTERVAL_MS: '50',
      AWS_REGION: 'ap-southeast-1',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (chunk) => {
    stdout += chunk.toString('utf8');
  });
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString('utf8');
  });

  let exited = false;
  const exitPromise = new Promise((resolve) => {
    child.once('exit', (code, signal) => {
      exited = true;
      resolve({ code, signal });
    });
  });

  try {
    // Wait past initial tick and multiple 50ms polling intervals
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(
      exited,
      false,
      `Expected CLI to remain running while polling, but it exited early (stdout=${stdout}, stderr=${stderr})`,
    );
    assert.equal(child.exitCode, null);
    assert.match(stdout, /\[ssm-sync\] Watching /);

    child.kill('SIGTERM');
    const result = await Promise.race([
      exitPromise,
      new Promise((_, reject) => setTimeout(() => reject(new Error('CLI did not exit after SIGTERM')), 3000)),
    ]);
    assert.ok(result.code === 0 || result.signal === 'SIGTERM');
  } finally {
    if (!exited) {
      child.kill('SIGKILL');
      await exitPromise.catch(() => {});
    }
    await fs.rm(dir, { recursive: true, force: true });
  }
});
