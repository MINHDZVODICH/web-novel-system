import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';

export const DEFAULT_TOKEN_FILE_PATH = '/home/opencode/.local/share/opencode/server-token.txt';
export const DEFAULT_SYNC_INTERVAL_MS = 5000;

function sha256Hex(value) {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function formatErrorMessage(error) {
  if (!error || typeof error !== 'object') {
    return String(error || 'Unknown error');
  }
  const name = typeof error.name === 'string' && error.name ? error.name : 'Error';
  const message = typeof error.message === 'string' && error.message ? error.message : 'Unknown error';
  return `${name}: ${message}`;
}

export async function syncTokenFileOnce({
  tokenFilePath = DEFAULT_TOKEN_FILE_PATH,
  ssmParamName,
  ssmClient,
  lastHash = null,
  readFile = (filePath) => fs.readFile(filePath, 'utf8'),
  logger = console,
}) {
  if (!ssmParamName || typeof ssmParamName !== 'string') {
    throw new Error('OPENCODE_TOKEN_SSM_PARAM is required.');
  }
  if (!ssmClient || typeof ssmClient.send !== 'function') {
    throw new Error('ssmClient with send() is required.');
  }

  let raw;
  try {
    raw = await readFile(tokenFilePath);
  } catch (error) {
    if (error && typeof error === 'object' && error.code === 'ENOENT') {
      return { synced: false, skipped: true, reason: 'missing_or_empty', hash: lastHash };
    }
    throw error;
  }

  const token = String(raw ?? '').trim();
  if (!token) {
    return { synced: false, skipped: true, reason: 'missing_or_empty', hash: lastHash };
  }

  const hash = sha256Hex(token);
  if (hash === lastHash) {
    return { synced: false, skipped: true, reason: 'unchanged', hash: lastHash };
  }

  await ssmClient.send(
    new PutParameterCommand({
      Name: ssmParamName,
      Value: token,
      Type: 'SecureString',
      Overwrite: true,
    }),
  );

  logger.log(`[ssm-sync] Updated SSM parameter ${ssmParamName} (sha256=${hash.slice(0, 12)})`);
  return { synced: true, skipped: false, reason: 'updated', hash };
}

export function createTokenSyncer({
  tokenFilePath = DEFAULT_TOKEN_FILE_PATH,
  ssmParamName,
  ssmClient,
  intervalMs = DEFAULT_SYNC_INTERVAL_MS,
  readFile,
  logger = console,
}) {
  const safeIntervalMs =
    Number.isFinite(intervalMs) && intervalMs > 0 ? Math.floor(intervalMs) : DEFAULT_SYNC_INTERVAL_MS;

  let lastHash = null;
  let stopped = false;
  let timer = null;
  let activeTick = null;

  async function tick() {
    if (stopped) {
      return;
    }
    try {
      const result = await syncTokenFileOnce({
        tokenFilePath,
        ssmParamName,
        ssmClient,
        lastHash,
        readFile,
        logger,
      });
      lastHash = result.hash;
    } catch (error) {
      logger.error(`[ssm-sync] Sync attempt failed: ${formatErrorMessage(error)}`);
    }
  }

  function scheduleNext() {
    if (stopped) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      if (stopped) {
        return;
      }
      activeTick = tick().finally(() => {
        activeTick = null;
        scheduleNext();
      });
    }, safeIntervalMs);
  }

  return {
    async start() {
      if (stopped) {
        return;
      }
      activeTick = tick().finally(() => {
        activeTick = null;
      });
      await activeTick;
      scheduleNext();
    },

    async stop() {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (activeTick) {
        await activeTick;
      }
    },

    getLastHash() {
      return lastHash;
    },
  };
}

async function runCli() {
  const ssmParamName = process.env.OPENCODE_TOKEN_SSM_PARAM?.trim() || '';
  if (!ssmParamName) {
    console.error('[ssm-sync] OPENCODE_TOKEN_SSM_PARAM environment variable is required.');
    process.exitCode = 1;
    return;
  }

  const tokenFilePath = process.env.TOKEN_FILE_PATH?.trim() || DEFAULT_TOKEN_FILE_PATH;
  const rawInterval = Number(process.env.SYNC_INTERVAL_MS || String(DEFAULT_SYNC_INTERVAL_MS));
  const intervalMs =
    Number.isFinite(rawInterval) && rawInterval > 0 ? Math.floor(rawInterval) : DEFAULT_SYNC_INTERVAL_MS;
  const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-southeast-1';

  const ssmClient = new SSMClient({ region });
  const syncer = createTokenSyncer({
    tokenFilePath,
    ssmParamName,
    ssmClient,
    intervalMs,
  });

  let shuttingDown = false;
  const shutdown = async (signal) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[ssm-sync] Received ${signal}, shutting down.`);
    await syncer.stop();
    process.exit(0);
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  console.log(`[ssm-sync] Watching ${tokenFilePath} -> ${ssmParamName} (interval=${intervalMs}ms)`);
  await syncer.start();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((error) => {
    console.error(`[ssm-sync] Fatal error: ${formatErrorMessage(error)}`);
    process.exitCode = 1;
  });
}
