import test from 'node:test';
import assert from 'node:assert/strict';

import { allocateTicketDiscounts, calculatePosMoney, hydrateSavedDiscount, paymentMethodValue, paymentsMatchTotal, validateCartStock } from '../src/utils/posMoney.js';

test('calculatePosMoney caps a fixed discount at the subtotal', () => {
    assert.deepEqual(
        calculatePosMoney({
            subtotal: 100,
            discount: { type: 'amount', value: 500 },
            taxes: []
        }),
        {
            subtotal: 100,
            discountAmount: 100,
            discountedSubtotal: 0,
            addedTax: 0,
            includedTax: 0,
            displayTax: 0,
            total: 0
        }
    );
});

test('calculatePosMoney computes included VAT after the discount', () => {
    const result = calculatePosMoney({
        subtotal: 200,
        discount: { discount_type: 'percentage', value: 10 },
        taxes: [{ rate: 12, calculation_type: 'included', rate_type: '%' }]
    });

    assert.equal(result.discountAmount, 20);
    assert.equal(result.total, 180);
    assert.equal(result.includedTax, 19.29);
});

test('calculatePosMoney computes added tax from the discounted subtotal', () => {
    const result = calculatePosMoney({
        subtotal: 100,
        discount: { type: 'amount', value: 20 },
        taxes: [{ rate: 12, calculation_type: 'added', rate_type: '%' }]
    });

    assert.equal(result.addedTax, 9.6);
    assert.equal(result.total, 89.6);
});

test('paymentsMatchTotal requires every split to add up to the total in cents', () => {
    assert.equal(paymentsMatchTotal([{ amount: 50 }, { amount: 30 }], 100), false);
    assert.equal(paymentsMatchTotal([{ amount: 33.33 }, { amount: 66.67 }], 100), true);
    assert.equal(paymentsMatchTotal([{ amount: 100.01 }], 100), false);
});

test('paymentMethodValue preserves configured non-cash payment names', () => {
    assert.equal(paymentMethodValue({ type: 'cash', name: 'Cash Drawer' }), 'cash');
    assert.equal(paymentMethodValue({ type: 'other', name: 'GCash' }), 'GCash');
    assert.equal(paymentMethodValue({ type: 'card', name: 'BPI Terminal' }), 'BPI Terminal');
    assert.equal(paymentMethodValue(null), 'Online Payment');
});

test('allocateTicketDiscounts reconciles cents across unsaved split tickets', () => {
    assert.deepEqual(allocateTicketDiscounts([1, 1, 1], 1), [0.33, 0.33, 0.34]);
    assert.deepEqual(allocateTicketDiscounts([0.01, 99.99], 100), [0.01, 99.99]);
});

test('validateCartStock blocks quantities exceeding available tracked stock', () => {
    const products = [
        { id: 1, name: 'Burger', track_stock: true, stock: 2 },
        { id: 2, name: 'Iced Tea', track_stock: false, stock: 0 }
    ];
    assert.deepEqual(validateCartStock([{ id: 1, quantity: 5 }, { id: 2, quantity: 10 }], products), [
        { id: 1, name: 'Burger', requested: 5, available: 2 }
    ]);
    assert.deepEqual(validateCartStock([{ id: 1, quantity: 2 }], products), []);
    assert.deepEqual(
        validateCartStock([{ id: 3, quantity: 4 }], [{ id: 3, name: 'Fries', track_stock: true, in_stock: 3 }]),
        [{ id: 3, name: 'Fries', requested: 4, available: 3 }]
    );
});

test('hydrateSavedDiscount preserves a saved percentage discount definition', () => {
    assert.deepEqual(hydrateSavedDiscount({
        discount_id: 8,
        discount_name: 'Senior',
        discount_type: 'percentage',
        discount_value: 10,
        discount_amount: 50,
    }), {
        id: 8,
        name: 'Senior',
        type: 'percentage',
        discount_type: 'percentage',
        value: 10,
    });
});
