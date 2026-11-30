const test = require('node:test');
const assert = require('node:assert/strict');

const { buildCurrentShiftLookup } = require('../lib/shiftScope');

test('current shift lookup prioritizes the physical POS device over cashier legacy shifts', () => {
    const lookup = buildCurrentShiftLookup({ branchId: '1', cashierId: '2', posDeviceId: '7' });

    assert.match(lookup.sql, /s\.pos_device_id = \?/);
    assert.match(lookup.sql, /s\.pos_device_id IS NULL AND s\.cashier_id = \?/);
    assert.match(lookup.sql, /CASE WHEN s\.pos_device_id = \? THEN 0 ELSE 1 END/);
    assert.match(lookup.sql, /gross_sales/);
    assert.match(lookup.sql, /discounts/);
    assert.match(lookup.sql, /net_sales/);
    assert.match(lookup.sql, /o\.status IN \('paid', 'refunded'\)/);
    assert.deepEqual(lookup.params, ['1', '7', '2', '7']);
});

test('current shift lookup falls back to a cashier shift when no device is configured', () => {
    const lookup = buildCurrentShiftLookup({ branchId: '1', cashierId: '2' });

    assert.doesNotMatch(lookup.sql, /WHERE s\.status = "open"[^]*AND \(s\.pos_device_id = \?/);
    assert.match(lookup.sql, /AND s\.cashier_id = \?/);
    assert.deepEqual(lookup.params, ['1', '2']);
});

test('current shift lookup can return the newest branch shift when no identity is supplied', () => {
    const lookup = buildCurrentShiftLookup({ branchId: '1' });

    assert.match(lookup.sql, /branch_id = \?/);
    assert.deepEqual(lookup.params, ['1']);
});
