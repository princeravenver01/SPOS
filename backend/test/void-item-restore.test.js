const assert = require('node:assert/strict');
const test = require('node:test');
const { voidOrderItemTransaction, VoidItemError, createVoidItemHandler } = require('../lib/voidItemService');

function createMockConnection({ order, targetItem, remainingItems = [], failOnSql = null }) {
  const log = { queries: [], committed: false, rolledBack: false };
  const conn = {
    async beginTransaction() {},
    async commit() { log.committed = true; },
    async rollback() { log.rolledBack = true; },
    async query(sql, params) {
      log.queries.push({ sql, params });
      if (failOnSql && sql.includes(failOnSql)) throw new Error(`Simulated failure on ${failOnSql}`);
      if (sql.includes('FROM orders WHERE id = ? FOR UPDATE')) return [[order]];
      if (sql.includes('FROM order_items WHERE id = ? AND order_id = ?')) return [[targetItem].filter(Boolean)];
      if (sql.includes('FROM order_items WHERE order_id = ?')) return [remainingItems];
      if (sql.includes('FROM products')) return [[{ id: 10, name: 'Burger', track_stock: 1, in_stock: 5 }]];
      if (sql.includes('FROM product_variants')) return [[{ id: 42, product_id: 10, stock: 3 }]];
      return [[]];
    },
    async execute(sql, params) {
      log.queries.push({ sql, params });
      if (failOnSql && sql.includes(failOnSql)) throw new Error(`Simulated failure on ${failOnSql}`);
      return [{ affectedRows: 1 }];
    }
  };
  return { conn, log };
}

test('voidOrderItemTransaction restores base-product stock, recalculates totals, and logs audit', async () => {
  const { conn, log } = createMockConnection({
    order: { id: 99, status: 'open', branch_id: 1, discount_amount: 0, discount_id: null },
    targetItem: { id: 501, order_id: 99, product_id: 10, variant_id: null, quantity: 2, price: 100 },
    remainingItems: [{ id: 502, order_id: 99, product_id: 11, quantity: 1, price: 150 }]
  });

  const res = await voidOrderItemTransaction(conn, {
    orderId: 99,
    itemId: 501,
    reason: 'Customer cancelled',
    manager: { id: 1, name: 'Prince' }
  });

  assert.equal(log.committed, true);
  assert.equal(log.rolledBack, false);
  assert.equal(res.order.total_amount, 150);
  assert.equal(res.order.gross_amount, 150);
  assert.equal(res.items.length, 1);

  const prodUpdate = log.queries.find((q) => q.sql.includes('UPDATE products SET in_stock'));
  assert.ok(prodUpdate, 'expected base product stock restore');
  const auditInsert = log.queries.find((q) => q.sql.includes('INSERT INTO void_audit_logs'));
  assert.ok(auditInsert, 'expected void_audit_logs insert');
  assert.equal(auditInsert.params[6], 200);
});

test('voidOrderItemTransaction restores variant stock with numeric stockAfter', async () => {
  const { conn, log } = createMockConnection({
    order: { id: 99, status: 'open', branch_id: 1, discount_amount: 0, discount_id: null },
    targetItem: { id: 501, order_id: 99, product_id: 10, variant_id: 42, quantity: 2, price: 100 },
    remainingItems: []
  });

  await voidOrderItemTransaction(conn, {
    orderId: 99,
    itemId: 501,
    reason: 'Wrong size',
    manager: { id: 1, name: 'Prince' }
  });

  const varUpdate = log.queries.find((q) => q.sql.includes('UPDATE product_variants'));
  assert.ok(varUpdate, 'expected variant stock restore');
  assert.deepEqual(varUpdate.params, [2, 42, 10]);

  const historyInsert = log.queries.find((q) => q.sql.includes('INSERT INTO inventory_history'));
  assert.ok(historyInsert, 'expected inventory_history insert');
  assert.ok(historyInsert.params.includes(5), 'expected numeric stockAfter (3 + 2 = 5)');
});

test('voidOrderItemTransaction returns 404 for missing/retried item without double-credit', async () => {
  const { conn, log } = createMockConnection({
    order: { id: 99, status: 'open', branch_id: 1 },
    targetItem: null
  });

  await assert.rejects(
    () => voidOrderItemTransaction(conn, { orderId: 99, itemId: 999, reason: 'Retry', manager: { id: 1, name: 'Prince' } }),
    (err) => err instanceof VoidItemError && err.status === 404
  );
  assert.equal(log.rolledBack, true);
  assert.equal(log.committed, false);
});

test('voidOrderItemTransaction rolls back all changes if audit insert fails', async () => {
  const { conn, log } = createMockConnection({
    order: { id: 99, status: 'open', branch_id: 1, discount_amount: 0 },
    targetItem: { id: 501, order_id: 99, product_id: 10, variant_id: null, quantity: 1, price: 100 },
    failOnSql: 'INSERT INTO void_audit_logs'
  });

  await assert.rejects(
    () => voidOrderItemTransaction(conn, { orderId: 99, itemId: 501, reason: 'Test rollback', manager: { id: 1, name: 'Prince' } }),
    /Simulated failure/
  );
  assert.equal(log.rolledBack, true);
  assert.equal(log.committed, false);
});

test('createVoidItemHandler returns 403 on 5 wrong PINs and 429 on lockout without calling voidOrderItemFn', async () => {
  const { validateVoidAuditInput } = require('../lib/kdsVoid');
  const { PinRateLimiter } = require('../lib/authMiddleware');
  delete global.__sposVoidPinLimiter;

  let txCalled = false;
  const mockDb = {
    async getConnection() {
      return {
        async query() { return [[{ id: 1, name: 'Prince', pin_hash: '9999' }]]; },
        release() {}
      };
    }
  };

  const handler = createVoidItemHandler({
    db: mockDb,
    voidOrderItemFn: async () => { txCalled = true; },
    validateVoidAuditInput,
    PinRateLimiter,
    bcrypt: { compare: async (a, b) => a === b },
    orderEvents: { emit() {} }
  });

  const makeRes = () => ({
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; }
  });

  for (let i = 0; i < 5; i++) {
    const res = makeRes();
    await handler({ params: { id: 99 }, user: { id: 7 }, body: { item_id: 501, reason: 'Test', manager_pin: '0000' } }, res);
    assert.equal(res.statusCode, 403);
    assert.equal(txCalled, false);
  }

  const lockedRes = makeRes();
  await handler({ params: { id: 99 }, user: { id: 7 }, body: { item_id: 501, reason: 'Test', manager_pin: '9999' } }, lockedRes);
  assert.equal(lockedRes.statusCode, 429);
  assert.equal(txCalled, false);
  delete global.__sposVoidPinLimiter;
});
