const assert = require('node:assert/strict');
const test = require('node:test');

const { isKdsOrderRequestAllowed } = require('../lib/kdsAccess');

test('KDS sessions can only list open tickets and mark their KDS status', () => {
  assert.equal(isKdsOrderRequestAllowed('GET', '/open'), true);
  assert.equal(isKdsOrderRequestAllowed('POST', '/42/kds-status'), true);
  assert.equal(isKdsOrderRequestAllowed('POST', '/create'), false);
  assert.equal(isKdsOrderRequestAllowed('POST', '/42/refund'), false);
  assert.equal(isKdsOrderRequestAllowed('PUT', '/42'), false);
});
