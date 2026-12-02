import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const AWS_DIR = resolve(SCRIPT_DIR, '..');
const REPO_ROOT = resolve(AWS_DIR, '..', '..');
const BACKEND_DIR = resolve(REPO_ROOT, 'backend');
const DIST_DIR = resolve(AWS_DIR, 'dist');
const OUTPUT_ZIP = resolve(DIST_DIR, 'image-verifier.zip');
const BUILD_IMAGE = 'node:22-bookworm-slim';

export function buildDockerArgs({
  backendDir = BACKEND_DIR,
  distDir = DIST_DIR,
  image = BUILD_IMAGE,
} = {}) {
  const packScript = [
    "const fs = require('node:fs');",
    "const path = require('node:path');",
    "const { zipSync } = require('/build/src-work/node_modules/fflate');",
    "const root = '/build/out';",
    'const files = {};',
    'function walk(dir) {',
    '  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {',
    '    const full = path.join(dir, entry.name);',
    "    const rel = path.relative(root, full).split(path.sep).join('/');",
    '    const stat = fs.statSync(full);',
    '    if (stat.isDirectory()) {',
    '      walk(full);',
    '    } else if (stat.isFile()) {',
    '      files[rel] = [new Uint8Array(fs.readFileSync(full)), { os: 3, attrs: (stat.mode & 0o777) << 16 }];',
    '    }',
    '  }',
    '}',
    'walk(root);',
    'const zipped = zipSync(files, { level: 6 });',
    "fs.writeFileSync('/dist-out/image-verifier.zip', zipped);",
    "console.log('Packed', Object.keys(files).length, 'files -> /dist-out/image-verifier.zip (' + zipped.length + ' bytes)');",
  ].join(' ');

  const containerScript = [
    'set -euo pipefail',
    'rm -rf /build && mkdir -p /build/src-work /build/out',
    'cp -a /src-backend/package.json /src-backend/package-lock.json /src-backend/lambdas /src-backend/src /build/src-work/',
    'cd /build/src-work',
    'npm ci --omit=dev --ignore-scripts --no-audit --no-fund',
    'npm install --no-save --no-audit --no-fund esbuild@0.28.2',
    './node_modules/.bin/esbuild lambdas/image-verifier/handler.ts --bundle --platform=node --target=node22 --format=cjs --external:sharp --outfile=/build/out/index.js',
    'cd /build/out',
    'node -e "require(\'node:fs\').writeFileSync(\'package.json\', JSON.stringify({name:\'image-verifier\',version:\'1.0.0\',private:true}))"',
    'npm install --omit=dev --no-package-lock --no-audit --no-fund sharp@0.35.5',
    'rm -f package.json',
    `node -e "${packScript}"`,
  ].join(' && ');

  return [
    'run',
    '--rm',
    '--platform',
    'linux/amd64',
    '-v',
    `${backendDir}:/src-backend:ro`,
    '-v',
    `${distDir}:/dist-out`,
    image,
    'bash',
    '-lc',
    containerScript,
  ];
}

export function packageLambda({ dryRun = false } = {}) {
  const dockerArgs = buildDockerArgs();
  if (dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          platform: 'linux/amd64',
          image: BUILD_IMAGE,
          outputZip: OUTPUT_ZIP,
          command: ['docker', ...dockerArgs],
        },
        null,
        2,
      ),
    );
    return { dryRun: true, outputZip: OUTPUT_ZIP, dockerArgs };
  }

  if (!existsSync(DIST_DIR)) {
    mkdirSync(DIST_DIR, { recursive: true });
  }

  const res = spawnSync('docker', dockerArgs, { stdio: 'inherit' });
  if (res.error) {
    throw res.error;
  }
  if (res.status !== 0) {
    throw new Error(`Docker Lambda build failed with exit code ${res.status}`);
  }
  if (!existsSync(OUTPUT_ZIP)) {
    throw new Error(`Expected output archive not found: ${OUTPUT_ZIP}`);
  }
  return { dryRun: false, outputZip: OUTPUT_ZIP, dockerArgs };
}

const currentFile = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === currentFile) {
  const dryRun = process.argv.includes('--dry-run');
  packageLambda({ dryRun });
}
