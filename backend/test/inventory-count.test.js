const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizeCountUpdates } = require('../lib/inventoryCount');

test('normalizeCountUpdates keeps saved zero counts and converts blanks to null', () => {
    assert.deepEqual(normalizeCountUpdates([
        { id: 4, counted_stock: '14' },
        { id: 5, counted_stock: 0 },
        { id: 6, counted_stock: '' }
    ]), [
        { id: 4, countedStock: 14 },
        { id: 5, countedStock: 0 },
        { id: 6, countedStock: null }
    ]);
});

test('normalizeCountUpdates rejects invalid item ids and quantities', () => {
    assert.throws(() => normalizeCountUpdates([{ id: null, counted_stock: 3 }]), /item id/i);
    assert.throws(() => normalizeCountUpdates([{ id: 2, counted_stock: 'not-a-number' }]), /counted stock/i);
    assert.throws(() => normalizeCountUpdates([{ id: 2, counted_stock: -1 }]), /negative/i);
});
