const assert = require('node:assert/strict');
const test = require('node:test');

test('cash-movement validation rejects invalid type or non-positive amount', () => {
  const isValidCashMovement = ({ shift_id, type, amount }) =>
    Boolean(shift_id) && ['pay_in', 'pay_out'].includes(type) && Number.isFinite(Number(amount)) && Number(amount) > 0;

  assert.equal(isValidCashMovement({ shift_id: 3, type: 'pay_in', amount: 500 }), true);
  assert.equal(isValidCashMovement({ shift_id: 3, type: 'pay_out', amount: 200 }), true);
  assert.equal(isValidCashMovement({ shift_id: 3, type: 'invalid', amount: 100 }), false);
  assert.equal(isValidCashMovement({ shift_id: 3, type: 'pay_in', amount: 0 }), false);
  assert.equal(isValidCashMovement({ shift_id: null, type: 'pay_in', amount: 100 }), false);
});
