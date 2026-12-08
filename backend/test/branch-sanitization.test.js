const assert = require('node:assert/strict');
const test = require('node:test');
const bcrypt = require('bcryptjs');

const { toPublicBranch, normalizeDashboardPin, verifyDashboardPin } = require('../routes/branches');

test('branch responses never expose the dashboard PIN', () => {
  const result = toPublicBranch({
    id: 7,
    name: 'Main',
    address: 'Tagum',
    dashboard_pin: 'do-not-return',
    created_at: '2026-11-30T00:00:00.000Z',
  });

  assert.deepEqual(result, {
    id: 7,
    name: 'Main',
    address: 'Tagum',
    created_at: '2026-11-30T00:00:00.000Z',
  });
  assert.equal(Object.hasOwn(result, 'dashboard_pin'), false);
});

test('dashboard PIN accepts a deliberate non-default four-digit value', () => {
  assert.equal(normalizeDashboardPin(' 4826 ', { required: true }), '4826');
});

test('blank dashboard PIN preserves the existing PIN during edits', () => {
  assert.equal(normalizeDashboardPin('', { required: false }), null);
  assert.equal(normalizeDashboardPin(undefined, { required: false }), null);
});

test('new branches require a dashboard PIN', () => {
  assert.throws(
    () => normalizeDashboardPin('', { required: true }),
    /Dashboard PIN is required/
  );
});

test('dashboard PIN rejects malformed and known default values', () => {
  for (const pin of ['123', '12345', '12ab', '0000', '1234']) {
    assert.throws(() => normalizeDashboardPin(pin, { required: true }));
  }
});

test('dashboard PIN verification supports newly hashed PINs and legacy values', async () => {
  const hash = await bcrypt.hash('4826', 4);
  assert.equal(await verifyDashboardPin('4826', hash), true);
  assert.equal(await verifyDashboardPin('0000', hash), false);
  assert.equal(await verifyDashboardPin('4826', '4826'), true);
});
