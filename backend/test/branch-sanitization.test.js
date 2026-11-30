const assert = require('node:assert/strict');
const test = require('node:test');

const { toPublicBranch } = require('../routes/branches');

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
