import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const STACK_ORDER = [
  '00-registry',
  '01-network',
  '02-data',
  '03-media',
  '04-compute-edge',
];

export const TEARDOWN_STACK_ORDER = [...STACK_ORDER].reverse();

export const SECRET_PARAMETER_KEYS = new Set([
  'DbPassword',
  'RedisAuthToken',
  'OriginVerifySecret',
  'CloudFrontPrivateKeyPem',
  'JwtSigningKey',
  'ResetTokenOutboxKey',
  'RankingsCursorSecret',
  'InternalProxySecret',
  'OpenAiApiKey',
  'GoogleClientId',
  'GoogleClientSecret',
  'SeedAdminPassword',
  'SeedDemoPassword',
  'DatabaseUrl',
  'RedisUrl',
]);

const URL_SAFE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

export function getStackName(prefix, stackSuffix) {
  if (!prefix || typeof prefix !== 'string') {
    throw new Error('prefix must be a non-empty string');
  }
  return `${prefix}-${stackSuffix}`;
}

export function generateCloudFrontKeyPairPem() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
  };
}

export function generateHexSecret(bytes = 32) {
  if (!Number.isInteger(bytes) || bytes <= 0) {
    throw new Error('bytes must be a positive integer');
  }
  return randomBytes(bytes).toString('hex');
}

export function generateUrlSafeSecret(length = 24) {
  if (!Number.isInteger(length) || length <= 0) {
    throw new Error('length must be a positive integer');
  }
  const chars = [];
  const limit = 256 - (256 % URL_SAFE_ALPHABET.length);
  while (chars.length < length) {
    const buf = randomBytes(Math.max(length * 2, 32));
    for (const byte of buf) {
      if (byte < limit) {
        chars.push(URL_SAFE_ALPHABET[byte % URL_SAFE_ALPHABET.length]);
        if (chars.length === length) break;
      }
    }
  }
  return chars.join('');
}

export function buildStackParameters(paramsObj = {}) {
  const entries = [];
  for (const [key, value] of Object.entries(paramsObj)) {
    if (value === undefined || value === null) {
      continue;
    }
    entries.push({
      ParameterKey: key,
      ParameterValue: String(value),
    });
  }
  return entries;
}

export function formatRedactedParameters(paramsInput, secretKeys = SECRET_PARAMETER_KEYS) {
  const secretSet = secretKeys instanceof Set ? secretKeys : new Set(secretKeys || []);
  const redacted = {};
  const entries = Array.isArray(paramsInput)
    ? paramsInput.map((item) => [item.ParameterKey, item.ParameterValue])
    : Object.entries(paramsInput || {});

  for (const [key, value] of entries) {
    if (value === undefined || value === null) {
      continue;
    }
    redacted[key] = secretSet.has(key) ? '[REDACTED]' : String(value);
  }
  return redacted;
}

export function parseStackOutputs(stackDescribeJson) {
  const raw =
    typeof stackDescribeJson === 'string'
      ? JSON.parse(stackDescribeJson)
      : stackDescribeJson;

  if (!raw) {
    return {};
  }

  let outputsList = [];
  if (Array.isArray(raw)) {
    outputsList = raw;
  } else if (Array.isArray(raw.Stacks)) {
    outputsList = raw.Stacks[0]?.Outputs || [];
  } else if (Array.isArray(raw.Outputs)) {
    outputsList = raw.Outputs;
  }

  const mapped = {};
  for (const item of outputsList) {
    if (item && typeof item.OutputKey === 'string') {
      mapped[item.OutputKey] = item.OutputValue;
    }
  }
  return mapped;
}

export function extractCoverUrls(payload) {
  const seen = new Set();
  const urls = [];

  function walk(node) {
    if (typeof node === 'string') {
      if (node.includes('/verified/') && !seen.has(node)) {
        seen.add(node);
        urls.push(node);
      }
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node && typeof node === 'object') {
      for (const val of Object.values(node)) walk(val);
    }
  }

  walk(payload);
  return urls;
}

export function hasSecureRefreshCookie(setCookieHeaders) {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : typeof setCookieHeaders === 'string'
      ? [setCookieHeaders]
      : [];

  return list.some((header) => {
    const parts = String(header)
      .split(';')
      .map((p) => p.trim());
    if (!parts[0]?.startsWith('__Secure-refresh=')) {
      return false;
    }
    const attrs = new Set(parts.slice(1).map((p) => p.toLowerCase()));
    return attrs.has('httponly') && attrs.has('secure');
  });
}

export function parseCliArgs(argv = []) {
  const parsed = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      parsed.help = true;
      continue;
    }
    if (!token.startsWith('--')) {
      parsed._.push(token);
      continue;
    }
    const eqIndex = token.indexOf('=');
    if (eqIndex !== -1) {
      const key = token.slice(2, eqIndex);
      const val = token.slice(eqIndex + 1);
      parsed[key] = val;
      continue;
    }
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('-')) {
      parsed[key] = next;
      i += 1;
    } else {
      parsed[key] = true;
    }
  }
  return parsed;
}

export function runCommand(cmd, args, { cwd, env, input, inherit = false, allowFailure = false } = {}) {
  const spawnOpts = {
    cwd,
    env,
    input,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : ['pipe', 'pipe', 'pipe'],
    shell: false,
  };
  let res = spawnSync(cmd, args, spawnOpts);

  if (
    res.error &&
    res.error.code === 'ENOENT' &&
    cmd === 'aws' &&
    process.platform === 'win32'
  ) {
    const winAwsPath = 'C:\\Program Files\\Amazon\\AWSCLIV2\\aws.exe';
    if (existsSync(winAwsPath)) {
      res = spawnSync(winAwsPath, args, spawnOpts);
    }
  }

  if (res.error) {
    throw res.error;
  }

  if (res.status !== 0 && !allowFailure) {
    const detail = (res.stderr || res.stdout || '').trim();
    throw new Error(
      `Command failed (${cmd} ${args.join(' ')}) with exit code ${res.status}${detail ? `: ${detail}` : ''}`,
    );
  }

  return {
    status: res.status ?? 1,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

export function awsJson(args, { region, allowFailure = false } = {}) {
  const fullArgs = [...args];
  if (region) {
    fullArgs.push('--region', region);
  }
  fullArgs.push('--output', 'json');
  const res = runCommand('aws', fullArgs, { allowFailure });
  if (res.status !== 0) {
    return null;
  }
  return res.stdout.trim() ? JSON.parse(res.stdout) : {};
}

export function awsText(args, { region, allowFailure = false } = {}) {
  const fullArgs = [...args];
  if (region) {
    fullArgs.push('--region', region);
  }
  fullArgs.push('--output', 'text');
  const res = runCommand('aws', fullArgs, { allowFailure });
  if (res.status !== 0) {
    return null;
  }
  return res.stdout.trim();
}

export function describeStack(stackName, region) {
  const res = runCommand(
    'aws',
    ['cloudformation', 'describe-stacks', '--stack-name', stackName, '--region', region, '--output', 'json'],
    { allowFailure: true },
  );
  if (res.status !== 0) {
    if (/does not exist/i.test(res.stderr)) {
      return null;
    }
    throw new Error(`describe-stacks failed for ${stackName}: ${res.stderr.trim()}`);
  }
  const parsed = JSON.parse(res.stdout);
  return parsed.Stacks?.[0] || null;
}

export function getStackOutputs(stackName, region) {
  const stack = describeStack(stackName, region);
  return stack ? parseStackOutputs(stack) : {};
}

export function upsertCloudFormationStack({
  stackName,
  templatePath,
  parametersObj = {},
  capabilities = ['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM'],
  region,
  onNoUpdates = null,
  describeStackFn = describeStack,
  getStackOutputsFn = getStackOutputs,
  runCmd = runCommand,
}) {
  const existing = describeStackFn(stackName, region);
  if (existing && (existing.StackStatus === 'ROLLBACK_COMPLETE' || existing.StackStatus === 'DELETE_FAILED')) {
    throw new Error(
      `Stack ${stackName} is in ${existing.StackStatus} state. Delete it first via cost-control.mjs or AWS CLI before re-deploying.`,
    );
  }

  const tempDir = mkdtempSync(join(tmpdir(), 'novelverse-cfn-'));
  const paramsPath = join(tempDir, 'params.json');

  try {
    const paramList = buildStackParameters(parametersObj);
    writeFileSync(paramsPath, JSON.stringify(paramList, null, 2), 'utf8');

    const action = existing ? 'update-stack' : 'create-stack';
    const waitCmd = existing ? 'stack-update-complete' : 'stack-create-complete';
    const args = [
      'cloudformation',
      action,
      '--stack-name',
      stackName,
      '--template-body',
      `file://${templatePath}`,
      '--parameters',
      `file://${paramsPath}`,
      '--region',
      region,
    ];
    if (capabilities.length > 0) {
      args.push('--capabilities', ...capabilities);
    }

    const res = runCmd('aws', args, { allowFailure: true });
    if (res.status !== 0) {
      if (existing && /No updates are to be performed/i.test(res.stderr)) {
        console.log(`[cfn] ${stackName}: no changes to apply.`);
        if (typeof onNoUpdates === 'function') {
          onNoUpdates(stackName);
        }
        return getStackOutputsFn(stackName, region);
      }
      throw new Error(`CloudFormation ${action} failed for ${stackName}: ${res.stderr.trim()}`);
    }

    console.log(`[cfn] Waiting for ${stackName} (${waitCmd})...`);
    runCmd('aws', ['cloudformation', 'wait', waitCmd, '--stack-name', stackName, '--region', region], {
      inherit: true,
    });
    return getStackOutputsFn(stackName, region);
  } finally {
    rmSync(tempDir, { recursive: true, force: true });
  }
}
