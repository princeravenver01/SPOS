const assert = require('node:assert/strict');
const test = require('node:test');

const { findOrderByClientUuid, isClientOrderUuidConflict } = require('../lib/orderIdempotency');

test('duplicate client UUID database errors are recognized for replay recovery', () => {
  assert.equal(isClientOrderUuidConflict({ code: 'ER_DUP_ENTRY', message: "Duplicate entry for key 'uq_orders_client_uuid'" }), true);
  assert.equal(isClientOrderUuidConflict({ code: 'ER_DUP_ENTRY', message: "Duplicate entry for key 'users.username'" }), false);
});

test('UUID replay lookup returns the original order identity', async () => {
  const calls = [];
  const connection = {
    async query(sql, params) {
      calls.push({ sql, params });
      return [[{ id: 42, status: 'paid' }]];
    },
  };
  assert.deepEqual(await findOrderByClientUuid(connection, 'order-uuid'), { id: 42, status: 'paid' });
  assert.deepEqual(calls[0].params, ['order-uuid']);
});
