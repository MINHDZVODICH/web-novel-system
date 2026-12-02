import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function inspectOpenCodeContainer(containerIdOrName) {
  const stdout = execFileSync('docker', ['inspect', containerIdOrName], { encoding: 'utf8' });
  const [info] = JSON.parse(stdout);
  assert(info, 'Container inspect returned empty');

  // 1. Status: running
  assert.equal(info.State?.Running, true, 'Container is not running');

  // 2. Readonly rootfs
  assert.equal(info.HostConfig?.ReadonlyRootfs, true, 'Rootfs must be read-only');

  // 3. Privileged: false
  assert.equal(info.HostConfig?.Privileged, false, 'Container must not be privileged');

  // 4. Host namespaces: none
  assert.notEqual(info.HostConfig?.NetworkMode, 'host', 'Must not use host network mode');
  assert.notEqual(info.HostConfig?.PidMode, 'host', 'Must not use host PID mode');
  assert.notEqual(info.HostConfig?.IpcMode, 'host', 'Must not use host IPC mode');

  // 5. Capabilities: ALL dropped
  const capDrop = info.HostConfig?.CapDrop || [];
  assert(capDrop.includes('ALL') || capDrop.includes('all'), 'Capabilities must drop ALL');

  // 6. Security opt: no-new-privileges
  const secOpts = info.HostConfig?.SecurityOpt || [];
  assert(secOpts.some(opt => opt.includes('no-new-privileges')), 'Security options must include no-new-privileges');

  // 7. Non-root user
  const user = info.Config?.User || '';
  const uid = parseInt(user.split(':')[0], 10);
  assert(user !== '' && user !== '0' && user !== 'root' && uid !== 0 && !isNaN(uid), `Container must run as non-root user (got: ${user})`);

  // 8. Port binding: loopback only (127.0.0.1) on 4096
  const portBindings = info.HostConfig?.PortBindings || {};
  const binding4096 = portBindings['4096/tcp'];
  assert(Array.isArray(binding4096) && binding4096.length > 0, 'Port 4096 must be published');
  for (const b of binding4096) {
    assert(b.HostIp === '127.0.0.1', `Port 4096 must only bind to 127.0.0.1 (got: ${b.HostIp})`);
    assert.equal(b.HostPort, '4096', `Host port must be 4096 (got: ${b.HostPort})`);
  }

  // 9. Only this stack's two named volumes are allowed; never allow host binds.
  const mounts = info.Mounts || [];
  const allowedMounts = new Map([
    ['/workspace', { name: 'novel-ai-engine_opencode-workspace', writable: false }],
    ['/home/opencode', { name: 'novel-ai-engine_opencode-state', writable: true }],
  ]);
  const seen = new Set();
  for (const m of mounts) {
    const dest = m.Destination;
    const expected = allowedMounts.get(dest);
    assert(expected, `Unexpected mount destination: ${dest}`);
    assert(!seen.has(dest), `Duplicate mount destination: ${dest}`);
    seen.add(dest);
    assert.equal(m.Type, 'volume', `Mount at ${dest} must be a named volume, never a host bind`);
    assert.equal(m.Name, expected.name, `Unexpected volume at ${dest}`);
    assert.equal(m.RW, expected.writable, `Incorrect mount write access at ${dest}`);
  }
  for (const dest of allowedMounts.keys()) assert(seen.has(dest), `Required mount missing: ${dest}`);

  return info;
}

export function verifyFilesystemRestrictions(containerIdOrName) {
  // A. Host canary file isolation
  const canaryFilename = `canary-isolation-check-${Date.now()}.txt`;
  const canaryHostPath = path.join(os.tmpdir(), canaryFilename);
  try {
    fs.writeFileSync(canaryHostPath, 'TOP-SECRET-CANARY', 'utf8');
    let canaryFound = false;
    try {
      const out = execFileSync('docker', ['exec', containerIdOrName, '/bin/sh', '-c', `cat /tmp/${canaryFilename} 2>/dev/null`], { encoding: 'utf8' });
      if (out.includes('TOP-SECRET-CANARY')) canaryFound = true;
    } catch {
      // Expected failure
    }
    assert.equal(canaryFound, false, 'Host canary file was unexpectedly accessible inside the container');
  } finally {
    try { fs.unlinkSync(canaryHostPath); } catch {}
  }

  // B. Workspace write protection (must fail)
  let workspaceWriteFailed = false;
  try {
    execFileSync('docker', ['exec', containerIdOrName, '/bin/sh', '-c', 'touch /workspace/forbidden-write.txt'], { encoding: 'utf8' });
  } catch (err) {
    workspaceWriteFailed = true;
  }
  assert.equal(workspaceWriteFailed, true, 'Writing to /workspace should have failed (read-only filesystem expected)');

  // C. Rootfs write protection (must fail)
  let rootfsWriteFailed = false;
  try {
    execFileSync('docker', ['exec', containerIdOrName, '/bin/sh', '-c', 'touch /forbidden-write.txt'], { encoding: 'utf8' });
  } catch (err) {
    rootfsWriteFailed = true;
  }
  assert.equal(rootfsWriteFailed, true, 'Writing to root filesystem should have failed (read-only filesystem expected)');

  // D. Allowed writable paths: /tmp (tmpfs) and /home/opencode (named state volume)
  execFileSync('docker', ['exec', containerIdOrName, '/bin/sh', '-c', 'echo ok > /tmp/check.txt && rm /tmp/check.txt'], { encoding: 'utf8' });
  execFileSync('docker', ['exec', containerIdOrName, '/bin/sh', '-c', 'echo ok > /home/opencode/check.txt && rm /home/opencode/check.txt'], { encoding: 'utf8' });
}

export function runAllChecks(target = 'novel-ai-engine-opencode-1') {
  console.log(`[check-opencode-container] Checking container "${target}"...`);
  inspectOpenCodeContainer(target);
  console.log(`[check-opencode-container]   ✓ Container metadata: running, readonly root, non-root user (10001:10001), caps dropped, no host namespaces, loopback port.`);
  verifyFilesystemRestrictions(target);
  console.log(`[check-opencode-container]   ✓ Filesystem isolation: host canary unreadable, /workspace and rootfs read-only, tmpfs and state volume writable.`);
  console.log(`[check-opencode-container] ALL CHECKS PASSED.`);
}

if (process.argv[1] && (process.argv[1].endsWith('check-opencode-container.mjs') || process.argv[1].endsWith('check-opencode-container'))) {
  try {
    const target = process.argv[2] || 'novel-ai-engine-opencode-1';
    runAllChecks(target);
  } catch (err) {
    console.error(`[check-opencode-container] FAILED:`, err.message);
    process.exit(1);
  }
}
