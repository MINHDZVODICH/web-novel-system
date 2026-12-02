import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { extractCoverUrls, hasSecureRefreshCookie, parseCliArgs } from './deploy-lib.mjs';

function printHelp() {
  console.log(`Usage: node infra/aws/scripts/smoke-test-cloud.mjs --url <cloudfront-url> [options]

Options:
  --url <https://...>       CloudFront HTTPS URL (required unless --help)
  --alb-url <http://...>    Optional direct ALB URL to verify bypass returns 403 / blocked
  --bucket <name>           Optional S3 media bucket name to verify direct S3 access returns 403
  --region <aws-region>     AWS region for S3 URL construction (default: ap-southeast-1)
  --email <email>           Optional login email to test POST /api/v1/auth/login cookie flags
  --password <password>     Optional login password paired with --email
  --output <json-path>      Optional path to write JSON probe results
  --dry-run                 Print probe plan without making network requests
  -h, --help                Show this help message
`);
}

async function fetchTimed(url, init = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(url, { ...init, signal: controller.signal, redirect: 'manual' });
    const text = await res.text();
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON response
    }
    return { ok: true, status: res.status, headers: res.headers, text, json, durationMs };
  } catch (err) {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    return { ok: false, error: err.message || String(err), durationMs };
  } finally {
    clearTimeout(timer);
  }
}

function getSetCookies(headers) {
  if (!headers) return [];
  if (typeof headers.getSetCookie === 'function') {
    return headers.getSetCookie();
  }
  const single = headers.get('set-cookie');
  return single ? [single] : [];
}

function stripTrailingSlash(url) {
  return String(url).replace(/\/+$/, '');
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    return;
  }

  const baseUrl = args.url ? stripTrailingSlash(args.url) : '';
  const albUrl = args['alb-url'] ? stripTrailingSlash(args['alb-url']) : '';
  const bucket = args.bucket ? String(args.bucket) : '';
  const region = String(args.region || 'ap-southeast-1');
  const email = args.email ? String(args.email) : '';
  const password = args.password ? String(args.password) : '';
  const outputPath = args.output ? resolve(String(args.output)) : '';
  const dryRun = Boolean(args['dry-run']);

  if (!baseUrl) {
    printHelp();
    throw new Error('--url <cloudfront-url> is required.');
  }

  if (dryRun) {
    console.log(JSON.stringify({
      mode: 'dry-run',
      baseUrl,
      albUrl: albUrl || null,
      bucket: bucket || null,
      region,
      checks: [
        'GET /health/ready (200, redis=connected)',
        'GET /api/v1/home cold vs warm latency (200)',
        'GET /api/v1/taxonomies (200)',
        ...(email && password ? ['POST /api/v1/auth/login (__Secure-refresh + HttpOnly + Secure)'] : []),
        'Signed /verified/* cover URL (200)',
        'Unsigned /verified/* CloudFront URL (403)',
        ...(bucket ? ['Direct S3 /verified/* URL (403)'] : []),
        ...(albUrl ? ['Direct ALB /api/v1/home bypass (403 or SG drop)'] : []),
        'GET /opencode/api/model (200)',
        'GET /opencode/api/integration (403)',
        'GET /opencode/..%2fapi/integration (403)',
      ],
    }, null, 2));
    return;
  }

  const checks = [];
  const record = (name, passed, status, detail, durationMs) => {
    checks.push({ name, passed, status, detail, durationMs });
    const badge = passed ? 'PASS' : 'FAIL';
    console.log(`[${badge}] ${name} (status=${status}, ${durationMs}ms) - ${detail}`);
  };

  // 1. /health/ready
  const health = await fetchTimed(`${baseUrl}/health/ready`);
  record(
    'GET /health/ready',
    Boolean(health.ok && health.status === 200 && health.json?.redis === 'connected'),
    health.status ?? 'ERR',
    health.ok ? `redis=${health.json?.redis}` : health.error,
    health.durationMs,
  );

  // 2. /api/v1/home (cold vs warm Redis cache hit)
  const homeCold = await fetchTimed(`${baseUrl}/api/v1/home`);
  const homeWarm = await fetchTimed(`${baseUrl}/api/v1/home`);
  record(
    'GET /api/v1/home (cold vs warm)',
    Boolean(homeCold.ok && homeCold.status === 200 && homeWarm.ok && homeWarm.status === 200),
    `${homeCold.status ?? 'ERR'}/${homeWarm.status ?? 'ERR'}`,
    `cold=${homeCold.durationMs}ms, warm=${homeWarm.durationMs}ms`,
    homeWarm.durationMs,
  );

  // 3. /api/v1/taxonomies
  const tax = await fetchTimed(`${baseUrl}/api/v1/taxonomies`);
  record(
    'GET /api/v1/taxonomies',
    Boolean(tax.ok && tax.status === 200),
    tax.status ?? 'ERR',
    tax.ok ? 'taxonomies reachable' : tax.error,
    tax.durationMs,
  );

  // 4. Optional login cookie check
  if (email && password) {
    const login = await fetchTimed(`${baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
      },
      body: JSON.stringify({ login: email, password }),
    });
    const setCookies = getSetCookies(login.headers);
    const cookieOk = hasSecureRefreshCookie(setCookies);
    record(
      'POST /api/v1/auth/login (__Secure-refresh cookie)',
      Boolean(login.ok && login.status === 200 && cookieOk),
      login.status ?? 'ERR',
      cookieOk ? '__Secure-refresh HttpOnly Secure present' : `cookies=${JSON.stringify(setCookies)}`,
      login.durationMs,
    );
  }

  // 5 & 6 & 7. Signed cover URL -> 200, unsigned CloudFront -> 403, direct S3 -> 403
  const coverUrls = extractCoverUrls(homeCold.json || homeWarm.json || {});
  if (coverUrls.length === 0) {
    record('Signed cover URL from /api/v1/home', false, 'N/A', 'No /verified/ URL found in /api/v1/home response', 0);
  } else {
    const rawSigned = coverUrls[0];
    const signedUrl = rawSigned.startsWith('http') ? rawSigned : `${baseUrl}${rawSigned}`;
    const signedRes = await fetchTimed(signedUrl);
    record(
      'GET signed cover URL',
      Boolean(signedRes.ok && signedRes.status === 200),
      signedRes.status ?? 'ERR',
      signedUrl.split('?')[0],
      signedRes.durationMs,
    );

    const parsedSigned = new URL(signedUrl);
    const unsignedUrl = `${baseUrl}${parsedSigned.pathname}`;
    const unsignedRes = await fetchTimed(unsignedUrl);
    record(
      'GET unsigned /verified/* on CloudFront',
      Boolean(unsignedRes.ok && unsignedRes.status === 403),
      unsignedRes.status ?? 'ERR',
      `expected 403 for ${parsedSigned.pathname}`,
      unsignedRes.durationMs,
    );

    if (bucket) {
      const s3KeyPath = parsedSigned.pathname.replace(/^\/+/, '');
      const s3Url = `https://${bucket}.s3.${region}.amazonaws.com/${s3KeyPath}`;
      const s3Res = await fetchTimed(s3Url);
      record(
        'GET direct S3 URL',
        Boolean(s3Res.ok && s3Res.status === 403),
        s3Res.status ?? 'ERR',
        `expected 403 for ${s3Url}`,
        s3Res.durationMs,
      );
    }
  }

  // 8. Direct ALB bypass
  if (albUrl) {
    const albRes = await fetchTimed(`${albUrl}/api/v1/home`, {}, 5000);
    const blocked = (albRes.ok && albRes.status === 403) || !albRes.ok;
    record(
      'GET direct ALB bypass',
      blocked,
      albRes.status ?? 'BLOCKED',
      albRes.ok ? `ALB returned HTTP ${albRes.status}` : `Blocked at SG/network (${albRes.error})`,
      albRes.durationMs,
    );
  }

  // 9, 10, 11. OpenCode proxy checks
  const ocModel = await fetchTimed(`${baseUrl}/opencode/api/model`);
  record(
    'GET /opencode/api/model',
    Boolean(ocModel.ok && ocModel.status === 200),
    ocModel.status ?? 'ERR',
    ocModel.ok ? 'OpenCode active model proxy reachable' : ocModel.error,
    ocModel.durationMs,
  );

  const ocAdmin = await fetchTimed(`${baseUrl}/opencode/api/integration`);
  record(
    'GET /opencode/api/integration',
    Boolean(ocAdmin.ok && ocAdmin.status === 403),
    ocAdmin.status ?? 'ERR',
    'expected 403 on blocked OpenCode admin route',
    ocAdmin.durationMs,
  );

  const ocTraversal = await fetchTimed(`${baseUrl}/opencode/..%2fapi/integration`);
  record(
    'GET /opencode/..%2fapi/integration (traversal)',
    Boolean(ocTraversal.ok && ocTraversal.status === 403),
    ocTraversal.status ?? 'ERR',
    'expected 403 on encoded path traversal',
    ocTraversal.durationMs,
  );

  const passedCount = checks.filter((c) => c.passed).length;
  const summary = {
    baseUrl,
    total: checks.length,
    passed: passedCount,
    failed: checks.length - passedCount,
    checks,
  };

  if (outputPath) {
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, JSON.stringify(summary, null, 2), 'utf8');
  }

  console.log(`\nSmoke test summary: ${passedCount}/${checks.length} checks passed.`);
  if (passedCount !== checks.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`[smoke-test] ERROR: ${err.message}`);
  process.exit(1);
});
