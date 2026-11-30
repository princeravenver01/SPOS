const test = require('node:test');
const assert = require('node:assert/strict');

const { deductTrackedStock, restoreTrackedStock, InventoryConflictError } = require('../services/inventoryService');

function fakeConnection({ product, variant }) {
    const calls = [];
    return {
        calls,
        async query(sql, params) {
            calls.push({ sql, params });
            if (sql.startsWith('SELECT track_stock')) return [[product].filter(Boolean)];
            if (sql.startsWith('SELECT stock FROM product_variants')) return [[variant].filter(Boolean)];
            if (sql.startsWith('UPDATE products') || sql.startsWith('UPDATE product_variants')) return [{ affectedRows: 1 }];
            if (sql.startsWith('INSERT INTO inventory_history')) return [{ affectedRows: 1 }];
            throw new Error(`Unexpected SQL: ${sql}`);
        }
    };
}

test('deductTrackedStock ignores products that do not track stock', async () => {
    const connection = fakeConnection({ product: { track_stock: 0, in_stock: 0 } });
    const result = await deductTrackedStock(connection, { id: 12, quantity: 2 }, { branchId: 1, reason: 'Sale #1' });

    assert.deepEqual(result, { tracked: false, productId: 12 });
    assert.equal(connection.calls.length, 1);
});

test('deductTrackedStock uses product_id instead of the saved-ticket line id', async () => {
    const connection = fakeConnection({ product: { track_stock: 0, in_stock: 0 } });

    await deductTrackedStock(
        connection,
        { id: 991, product_id: 13, quantity: 1 },
        { branchId: 1, reason: 'Ticket Checkout #4' }
    );

    assert.deepEqual(connection.calls[0].params, [13]);
});

test('deductTrackedStock atomically reduces sufficient base-product stock', async () => {
    const connection = fakeConnection({ product: { track_stock: 1, in_stock: '3.00' } });
    const result = await deductTrackedStock(connection, { id: 13, quantity: 2 }, { branchId: 1, reason: 'Sale #2' });

    assert.equal(result.stockAfter, 1);
    assert.match(connection.calls[1].sql, /UPDATE products SET in_stock = in_stock - \?.*in_stock >= \?/);
    assert.deepEqual(connection.calls[1].params, [2, 13, 2]);
});

test('deductTrackedStock rejects insufficient base-product stock', async () => {
    const connection = fakeConnection({ product: { track_stock: 1, in_stock: '1.00' } });

    await assert.rejects(
        () => deductTrackedStock(connection, { id: 13, quantity: 2, name: 'Cheese Burger' }, { branchId: 1, reason: 'Sale #3' }),
        error => error instanceof InventoryConflictError && error.code === 'INSUFFICIENT_STOCK'
    );
    assert.equal(connection.calls.length, 1);
});

test('deductTrackedStock reduces the selected variant instead of parent stock', async () => {
    const connection = fakeConnection({
        product: { track_stock: 1, in_stock: '-2.00' },
        variant: { stock: '3.00' }
    });
    const result = await deductTrackedStock(connection, { id: 13, variant_id: 17, variant_name: 'Medium', quantity: 2 }, { branchId: 1, reason: 'Sale #4' });

    assert.equal(result.stockAfter, 1);
    assert.match(connection.calls[2].sql, /UPDATE product_variants SET stock = stock - \?/);
    assert.deepEqual(connection.calls[2].params, [2, 17, 13, 2]);
    assert.equal(connection.calls.some(call => call.sql.startsWith('UPDATE products')), false);
});

test('deductTrackedStock rejects insufficient selected-variant stock', async () => {
    const connection = fakeConnection({
        product: { track_stock: 1, in_stock: '50.00' },
        variant: { stock: '1.00' }
    });

    await assert.rejects(
        () => deductTrackedStock(connection, { id: 13, variant_id: 17, variant_name: 'Medium', quantity: 2 }, { branchId: 1, reason: 'Sale #5' }),
        error => error instanceof InventoryConflictError && /Medium/.test(error.message)
    );
});

test('restoreTrackedStock returns stock to the selected variant', async () => {
    const connection = fakeConnection({
        product: { track_stock: 1, in_stock: '10.00' },
        variant: { stock: '3.00' }
    });
    const result = await restoreTrackedStock(connection, { product_id: 13, variant_id: 17, quantity: 2 }, { branchId: 1, reason: 'Refund #4' });

    assert.equal(result.stockAfter, 5);
    assert.match(connection.calls[2].sql, /UPDATE product_variants SET stock = stock \+ \?/);
    assert.equal(connection.calls.some(call => call.sql.startsWith('UPDATE products')), false);
});
