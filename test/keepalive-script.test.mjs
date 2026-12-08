import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();
const fixtureRoot = path.join(root, 'tmp', 'keepalive-test');
const fakeBin = path.join(fixtureRoot, 'bin');
const callsPath = path.join(fixtureRoot, 'calls.log');

test('healthy keepalive uses /api/health and does not restart the backend', () => {
  rmSync(fixtureRoot, { recursive: true, force: true });
  mkdirSync(fakeBin, { recursive: true });

  writeFileSync(path.join(fakeBin, 'curl'), `#!/bin/sh\necho "$@" >> "$SPOS_TEST_CALLS"\necho '{"ok":true}'\n`);
  writeFileSync(path.join(fakeBin, 'pm2'), `#!/bin/sh\necho "pm2 $@" >> "$SPOS_TEST_CALLS"\n`);
  chmodSync(path.join(fakeBin, 'curl'), 0o755);
  chmodSync(path.join(fakeBin, 'pm2'), 0o755);

  const bashRoot = spawnSync('bash', ['-lc', 'pwd -P'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout.trim();
  const bashFixtureRoot = `${bashRoot}/tmp/keepalive-test`;

  const command = [
    `PATH=${bashFixtureRoot}/bin:/usr/bin:/bin`,
    `SPOS_HOME_DIR=${bashFixtureRoot}`,
    `SPOS_NODE_BIN_DIR=${bashFixtureRoot}/missing-node-bin`,
    `SPOS_BACKEND_DIR=${bashFixtureRoot}/backend`,
    `SPOS_KEEPALIVE_LOG=${bashFixtureRoot}/keepalive.log`,
    `SPOS_TEST_CALLS=${bashFixtureRoot}/calls.log`,
    'bash scripts/keepalive_spos.sh',
  ].join(' ');

  const result = spawnSync('bash', ['-lc', command], {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  const calls = readFileSync(callsPath, 'utf8');
  assert.match(calls, /http:\/\/localhost\/api\/health/);
  assert.doesNotMatch(calls, /pm2/);
});
