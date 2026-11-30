const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateTaxReport } = require('../lib/taxReport');

test('added percentage tax is extracted from the POS net total instead of added twice', () => {
    const result = calculateTaxReport({
        orders: [{ id: 1, branch_id: 2, dining_option_id: 1, net_amount: 112 }],
        taxes: [{ id: 7, name: 'VAT', rate: 12, rate_type: '%', calculation_type: 'added' }],
        taxBranches: [{ tax_id: 7, branch_id: 2 }],
        taxDining: []
    });

    assert.equal(result.tableData[0].taxable_sales, 100);
    assert.equal(result.tableData[0].tax_amount, 12);
});

test('included tax uses the discounted net sale as the tax-inclusive amount', () => {
    const result = calculateTaxReport({
        orders: [{ id: 1, branch_id: 2, dining_option_id: 1, net_amount: 180 }],
        taxes: [{ id: 7, name: 'VAT', rate: 12, rate_type: '%', calculation_type: 'included' }],
        taxBranches: [],
        taxDining: []
    });

    assert.ok(Math.abs(result.tableData[0].taxable_sales - 160.7142857143) < 0.000001);
    assert.ok(Math.abs(result.tableData[0].tax_amount - 19.2857142857) < 0.000001);
});

test('multiple added taxes share the same pre-tax base', () => {
    const result = calculateTaxReport({
        orders: [{ id: 1, branch_id: 2, dining_option_id: 1, net_amount: 117 }],
        taxes: [
            { id: 7, name: 'VAT', rate: 12, rate_type: '%', calculation_type: 'added' },
            { id: 8, name: 'Service', rate: 5, rate_type: 'PHP', calculation_type: 'added' }
        ],
        taxBranches: [],
        taxDining: []
    });

    assert.equal(result.tableData[0].taxable_sales, 100);
    assert.equal(result.tableData[0].tax_amount, 12);
    assert.equal(result.tableData[1].taxable_sales, 100);
    assert.equal(result.tableData[1].tax_amount, 5);
});
