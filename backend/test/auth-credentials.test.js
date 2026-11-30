const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');

const { verifyStoredCredential, authCookieOptions, logoutCookieOptions, publicAuthResult } = require('../routes/auth');

test('administrator PIN verification supports bcrypt hashes and rejects a wrong PIN', async () => {
  const hash = await bcrypt.hash('4829', 4);
  assert.equal(await verifyStoredCredential('4829', hash), true);
  assert.equal(await verifyStoredCredential('1111', hash), false);
});

test('authentication cookies are HTTP-only and secure in production', () => {
  assert.deepEqual(authCookieOptions({ NODE_ENV: 'production' }), {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  });
});

test('login responses do not expose the bearer token to JavaScript', () => {
  const result = publicAuthResult({ id: 9, username: 'cashier' });
  assert.deepEqual(result, { success: true, user: { id: 9, username: 'cashier' } });
  assert.equal(Object.hasOwn(result, 'token'), false);
});

test('logout clears the same secure cookie path used by login', () => {
  assert.deepEqual(logoutCookieOptions({ NODE_ENV: 'production' }), {
    httpOnly: true,
    secure: true,
    sameSite: 'strict',
    path: '/',
  });
});
