const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

function requestHealth(socketPath) {
  return new Promise((resolve, reject) => {
    const request = http.get({ socketPath, path: '/api/health' }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ statusCode: response.statusCode, body }));
    });
    request.on('error', reject);
  });
}

test('production server listens on SOCKET_PATH when USE_SOCKET is true', async () => {
  const socketPath = process.platform === 'win32'
    ? `\\\\.\\pipe\\spos-server-test-${process.pid}-${Date.now()}`
    : path.join('/tmp', `spos-server-test-${process.pid}-${Date.now()}.sock`);
  const serverPath = path.join(__dirname, '..', 'server.js');
  const child = spawn(process.execPath, [serverPath], {
    cwd: path.dirname(serverPath),
    env: {
      ...process.env,
      NODE_ENV: 'test',
      PORT: '0',
      USE_SOCKET: 'true',
      SOCKET_PATH: socketPath,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });

  try {
    const deadline = Date.now() + 8_000;
    let response;
    let lastError;
    while (Date.now() < deadline) {
      try {
        response = await requestHealth(socketPath);
        break;
      } catch (error) {
        lastError = error;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    assert.ok(response, `server never accepted socket requests: ${lastError?.message}\n${output}`);
    assert.equal(response.statusCode, 200);
    assert.equal(JSON.parse(response.body).ok, true);
  } finally {
    child.kill('SIGTERM');
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 2_000)),
    ]);
  }
});
