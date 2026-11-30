const test = require('node:test');
const assert = require('node:assert/strict');

const { finalizedOrdersWhere, finalizedOrdersAnd } = require('../lib/reportOrders');

test('finalizedOrdersWhere excludes open tickets from sales queries', () => {
    assert.equal(finalizedOrdersWhere('o'), "WHERE o.status IN ('paid', 'refunded')");
});

test('finalizedOrdersAnd appends the finalized-order predicate to an existing condition', () => {
    assert.equal(finalizedOrdersAnd('sale'), "AND sale.status IN ('paid', 'refunded')");
});
