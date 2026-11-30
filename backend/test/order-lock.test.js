const test = require('node:test');
const assert = require('node:assert/strict');

const { lockOrderForUpdate, shouldRestockOrder } = require('../lib/orderLock');

test('lockOrderForUpdate takes a row lock before checkout or refund decisions', async () => {
    const calls = [];
    const connection = {
        async query(sql, params) {
            calls.push({ sql, params });
            return [[{ id: 44, status: 'open' }]];
        }
    };

    const order = await lockOrderForUpdate(connection, 44);

    assert.equal(order.id, 44);
    assert.match(calls[0].sql, /SELECT \* FROM orders WHERE id = \? FOR UPDATE/);
    assert.deepEqual(calls[0].params, [44]);
});

test('partial monetary refunds never restock the full order', () => {
    assert.equal(shouldRestockOrder({ restockItems: true, isFullRefund: false }), false);
    assert.equal(shouldRestockOrder({ restockItems: true, isFullRefund: true }), true);
    assert.equal(shouldRestockOrder({ restockItems: false, isFullRefund: true }), false);
});
