const test = require('node:test');
const assert = require('node:assert/strict');

const {
    OrderValidationError,
    normalizeOrderMoney,
    validatePayments,
    recalculatePercentageDiscount
} = require('../lib/orderMoney');

test('normalizeOrderMoney rejects a discount greater than the item subtotal', () => {
    assert.throws(
        () => normalizeOrderMoney({
            items: [{ price: 100, quantity: 1 }],
            totalAmount: 0,
            discountAmount: 500
        }),
        error => error instanceof OrderValidationError && /discount/i.test(error.message)
    );
});

test('normalizeOrderMoney rejects a negative total even when item data is missing', () => {
    assert.throws(
        () => normalizeOrderMoney({ items: [], totalAmount: -0.01, discountAmount: 0 }),
        error => error instanceof OrderValidationError && /negative/i.test(error.message)
    );
});

test('normalizeOrderMoney rejects a claimed total below the item subtotal without a matching discount', () => {
    assert.throws(
        () => normalizeOrderMoney({
            items: [{ price: 100, quantity: 1 }],
            totalAmount: 50,
            discountAmount: 0
        }),
        error => error instanceof OrderValidationError && /subtotal/i.test(error.message)
    );
});

test('normalizeOrderMoney returns cent-safe gross and net amounts', () => {
    assert.deepEqual(
        normalizeOrderMoney({
            items: [{ price: 33.33, quantity: 3 }],
            totalAmount: 89.99,
            discountAmount: 10
        }),
        {
            subtotal: 99.99,
            discountAmount: 10,
            grossAmount: 99.99,
            netAmount: 89.99,
            totalAmount: 89.99
        }
    );
});

test('validatePayments rejects under-collection and over-collection', () => {
    assert.throws(
        () => validatePayments([
            { method: 'cash', amount: 50 },
            { method: 'cash', amount: 30 }
        ], 100),
        error => error instanceof OrderValidationError && /exactly/i.test(error.message)
    );

    assert.throws(
        () => validatePayments([{ method: 'cash', amount: 100.01 }], 100),
        error => error instanceof OrderValidationError && /exactly/i.test(error.message)
    );
});

test('validatePayments accepts an exact mixed tender and normalizes cents', () => {
    assert.deepEqual(
        validatePayments([
            { method: 'cash', amount: '50.00' },
            { method: 'GCash', amount: 50 }
        ], 100),
        [
            { method: 'cash', amount: 50 },
            { method: 'GCash', amount: 50 }
        ]
    );
});

test('money validation rejects blank totals and malformed payment collections', () => {
    assert.throws(
        () => normalizeOrderMoney({ items: [], totalAmount: '', discountAmount: 0 }),
        /invalid money/i
    );
    assert.throws(() => validatePayments({}, 100), /array/i);
});

test('recalculatePercentageDiscount updates discount amount when ticket subtotal changes', () => {
    assert.equal(recalculatePercentageDiscount(300, { type: 'percentage', value: 10 }), 30);
    assert.equal(recalculatePercentageDiscount(500, { type: 'percentage', value: 10 }), 50);
    assert.equal(recalculatePercentageDiscount(600, { type: 'percentage', value: 10 }), 60);
    assert.equal(recalculatePercentageDiscount(500, { type: 'fixed', value: 30 }), null);
});

test('normalizeOrderMoney derives the total from item subtotal and discount instead of trusting a stale client total', () => {
    assert.deepEqual(
        normalizeOrderMoney({
            items: [{ price: 100, quantity: 5 }],
            totalAmount: 470,
            discountAmount: 50
        }),
        {
            subtotal: 500,
            discountAmount: 50,
            grossAmount: 500,
            netAmount: 450,
            totalAmount: 450
        }
    );
});
