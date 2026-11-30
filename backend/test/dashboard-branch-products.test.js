const test = require('node:test');
const assert = require('node:assert/strict');

const { branchPerformanceQuery } = require('../lib/dashboardQueries');

test('branch performance query groups product counts and low-stock alerts by branch', () => {
    const sql = branchPerformanceQuery();

    assert.match(sql, /product_totals\.total_products/);
    assert.match(sql, /GROUP BY p\.branch_id/);
    assert.match(sql, /product_totals\.branch_id = b\.id/);
    assert.match(sql, /variant_count, 0\) > 0 THEN v\.variant_stock/);
    assert.doesNotMatch(sql, /SELECT\s+COUNT\(\*\).*FROM products\s*$/s);
});

test('branch performance query evaluates today in Asia Manila', () => {
    const sql = branchPerformanceQuery();

    assert.match(sql, /CONVERT_TZ\(created_at, '\+00:00', '\+08:00'\)/);
    assert.match(sql, /CONVERT_TZ\(UTC_TIMESTAMP\(\), '\+00:00', '\+08:00'\)/);
});
