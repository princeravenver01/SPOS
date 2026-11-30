const assert = require('node:assert/strict');
const test = require('node:test');

const {
  signToken,
  verifyToken,
  requireAuth,
  requireRole,
  requirePermission,
  requireScope,
  requireReadOnlyForScope,
  requireMatchingKdsBranch,
  assertSecureAuthConfiguration,
  PinRateLimiter,
} = require('../lib/authMiddleware');

test('signToken and verifyToken round-trip user payload', () => {
  const token = signToken({ id: 5, username: 'borge', role: 'Cashier' });
  const decoded = verifyToken(token);
  assert.equal(decoded.id, 5);
  assert.equal(decoded.username, 'borge');
  assert.equal(decoded.role, 'Cashier');
});

test('requireAuth rejects requests without a valid token', () => {
  let statusCode = null;
  let jsonBody = null;
  let nextCalled = false;

  const req = { headers: {} };
  const res = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(body) {
      jsonBody = body;
      return this;
    },
  };

  requireAuth(req, res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(statusCode, 401);
  assert.ok(jsonBody.error);
});

test('PinRateLimiter locks out after 5 failed attempts', () => {
  const limiter = new PinRateLimiter({ maxAttempts: 5, windowMs: 60_000 });
  for (let i = 0; i < 4; i++) {
    assert.equal(limiter.isLocked('user:5'), false);
    limiter.recordFailure('user:5');
  }
  assert.equal(limiter.isLocked('user:5'), false);
  limiter.recordFailure('user:5');
  assert.equal(limiter.isLocked('user:5'), true);

  limiter.reset('user:5');
  assert.equal(limiter.isLocked('user:5'), false);
});

test('requireRole allows matching roles and rejects a cashier', () => {
  const middleware = requireRole('Administrator', 'Manager');
  const outcomes = [];
  const response = () => ({
    status(code) {
      outcomes.push(code);
      return this;
    },
    json() { return this; },
  });

  let adminNext = false;
  middleware({ user: { role: 'administrator' } }, response(), () => { adminNext = true; });
  assert.equal(adminNext, true);

  let cashierNext = false;
  middleware({ user: { role: 'Cashier' } }, response(), () => { cashierNext = true; });
  assert.equal(cashierNext, false);
  assert.equal(outcomes.at(-1), 403);
});

test('production startup rejects a missing or placeholder token secret', () => {
  assert.throws(
    () => assertSecureAuthConfiguration({ NODE_ENV: 'production' }),
    /JWT_SECRET|SESSION_SECRET/
  );
  assert.throws(
    () => assertSecureAuthConfiguration({
      NODE_ENV: 'production',
      JWT_SECRET: 'spos-local-secret-change-in-prod',
    }),
    /placeholder|secure/i
  );
  assert.doesNotThrow(() => assertSecureAuthConfiguration({
    NODE_ENV: 'production',
    JWT_SECRET: 'a-production-secret-that-is-long-and-random-123456',
  }));
});

test('requirePermission allows administrators or an explicit permission but rejects a cashier', () => {
  const middleware = requirePermission('view_reports');
  function invoke(user) {
    let statusCode = null;
    let nextCalled = false;
    middleware(
      { user },
      {
        status(code) { statusCode = code; return this; },
        json() { return this; },
      },
      () => { nextCalled = true; }
    );
    return { statusCode, nextCalled };
  }

  assert.deepEqual(invoke({ role: 'Administrator' }), { statusCode: null, nextCalled: true });
  assert.deepEqual(
    invoke({ role: 'Auditor', permissions: { view_reports: true } }),
    { statusCode: null, nextCalled: true }
  );
  assert.deepEqual(
    invoke({ role: 'Cashier', permissions: { view_reports: false } }),
    { statusCode: 403, nextCalled: false }
  );
});

test('scope middleware restricts KDS sessions to explicitly allowed routes and read methods', () => {
  function response() {
    return { statusCode: null, status(code) { this.statusCode = code; return this; }, json() { return this; } };
  }
  let nextCalled = false;
  const denied = response();
  requireScope('pos', 'admin')({ user: { scope: 'kds' } }, denied, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(denied.statusCode, 403);

  const readOnly = requireReadOnlyForScope('kds');
  const getResponse = response();
  readOnly({ user: { scope: 'kds' }, method: 'GET' }, getResponse, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  nextCalled = false;
  const postResponse = response();
  readOnly({ user: { scope: 'kds' }, method: 'POST' }, postResponse, () => { nextCalled = true; });
  assert.equal(nextCalled, false);
  assert.equal(postResponse.statusCode, 403);
});

test('KDS branch scope rejects reads for a different branch', () => {
  const middleware = requireMatchingKdsBranch();
  function invoke(requestedBranch) {
    let statusCode = null;
    let nextCalled = false;
    middleware(
      { user: { scope: 'kds', branch_id: 3 }, query: { branch_id: requestedBranch }, body: {} },
      { status(code) { statusCode = code; return this; }, json() { return this; } },
      () => { nextCalled = true; }
    );
    return { statusCode, nextCalled };
  }
  assert.deepEqual(invoke('3'), { statusCode: null, nextCalled: true });
  assert.deepEqual(invoke('4'), { statusCode: 403, nextCalled: false });
});
