const test = require('node:test');
const assert = require('node:assert/strict');

const { allocateAmountByWeights, allocateSplitTotals, copyableTicketFields, ticketGrossAmount } = require('../lib/ticketTotals');

test('allocateAmountByWeights preserves added tax or surcharge cents across split tickets', () => {
    assert.deepEqual(allocateAmountByWeights([50, 50], 112), [56, 56]);
    assert.deepEqual(allocateAmountByWeights([1, 1, 1], 1), [0.33, 0.33, 0.34]);
});

test('allocateSplitTotals reconciles proportional discounts to the source cents', () => {
    assert.deepEqual(
        allocateSplitTotals([1, 1, 1], 1),
        [
            { grossAmount: 1, discountAmount: 0.33, netAmount: 0.67, totalAmount: 0.67 },
            { grossAmount: 1, discountAmount: 0.33, netAmount: 0.67, totalAmount: 0.67 },
            { grossAmount: 1, discountAmount: 0.34, netAmount: 0.66, totalAmount: 0.66 }
        ]
    );
});

test('allocateSplitTotals never assigns more discount than a ticket gross amount', () => {
    assert.deepEqual(
        allocateSplitTotals([0.01, 99.99], 100),
        [
            { grossAmount: 0.01, discountAmount: 0.01, netAmount: 0, totalAmount: 0 },
            { grossAmount: 99.99, discountAmount: 99.99, netAmount: 0, totalAmount: 0 }
        ]
    );
});

test('copyableTicketFields preserves branch, device, pax, dining, customer, and discount snapshots', () => {
    assert.deepEqual(
        copyableTicketFields({
            user_id: 4,
            table_id: 6,
            customer_id: 8,
            dining_option_id: 2,
            branch_id: 3,
            pax: 5,
            pos_device_id: 9,
            discount_id: 7,
            discount_name: 'TEST-CIC 20'
        }),
        {
            userId: 4,
            tableId: 6,
            customerId: 8,
            diningOptionId: 2,
            branchId: 3,
            pax: 5,
            posDeviceId: 9,
            discountId: 7,
            discountName: 'TEST-CIC 20'
        }
    );
});

test('ticketGrossAmount uses quantity and the saved item price', () => {
    assert.equal(ticketGrossAmount([
        { quantity: 2, price_at_time: 12.34 },
        { quantity: 1, price: 0.32 }
    ]), 25);
});

test('ticketGrossAmount rejects negative split quantities and prices', () => {
    assert.throws(() => ticketGrossAmount([{ quantity: -1, price: 10 }]), /quantity/i);
    assert.throws(() => ticketGrossAmount([{ quantity: 1, price: -10 }]), /price/i);
});
