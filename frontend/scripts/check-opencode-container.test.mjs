import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { inspectOpenCodeContainer } from './check-opencode-container.mjs';

const workspace = { Type: 'volume', Name: 'novel-ai-engine_opencode-workspace', Destination: '/workspace', RW: false };
const state = { Type: 'volume', Name: 'novel-ai-engine_opencode-state', Destination: '/home/opencode', RW: true };
function inspect(t, mounts) {
  const info = {
    State: { Running: true }, Config: { User: '10001:10001' },
    HostConfig: { ReadonlyRootfs: true, Privileged: false, CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], PortBindings: { '4096/tcp': [{ HostIp: '127.0.0.1', HostPort: '4096' }] } },
    Mounts: mounts,
  };
  t.mock.method(childProcess, 'execFileSync', () => JSON.stringify([info]));
  syncBuiltinESMExports();
  t.after(() => { t.mock.restoreAll(); syncBuiltinESMExports(); });
  return () => inspectOpenCodeContainer('test-container');
}

test('accepts only the expected state and read-only workspace volumes', t => {
  assert.doesNotThrow(inspect(t, [workspace, state]));
});

for (const [name, mounts] of [
  ['Linux host bind', [workspace, state, { Type: 'bind', Source: '/home/user', Destination: '/host', RW: false }]],
  ['Windows host bind at an allowed destination', [{ ...workspace, Type: 'bind', Source: 'D:\\repo' }, state]],
  ['Docker socket at another destination', [workspace, state, { Type: 'bind', Source: '/var/run/docker.sock', Destination: '/socket' }]],
  ['unexpected named volume', [workspace, state, { Type: 'volume', Name: 'private-data', Destination: '/extra' }]],
  ['wrong workspace volume', [{ ...workspace, Name: 'other-workspace' }, state]],
  ['missing workspace', [state]],
  ['missing state', [workspace]],
  ['duplicate destination', [workspace, state, workspace]],
  ['writable workspace', [{ ...workspace, RW: true }, state]],
  ['read-only state', [workspace, { ...state, RW: false }]],
]) {
  test(`rejects ${name}`, t => {
    assert.throws(inspect(t, mounts), /mount|volume|workspace|state/i);
  });
}
