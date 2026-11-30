const test = require('node:test');
const assert = require('node:assert/strict');

const { discountNameSql, paymentMethodSql } = require('../lib/reportLabels');

test('discount label prefers the immutable order snapshot and falls back safely', () => {
    assert.equal(
        discountNameSql('o', 'd'),
        "COALESCE(NULLIF(TRIM(o.discount_name), ''), NULLIF(TRIM(d.name), ''), 'Manual Discount')"
    );
});

test('payment label treats null and blank names as Unknown', () => {
    assert.equal(
        paymentMethodSql('p'),
        "COALESCE(NULLIF(TRIM(p.payment_method), ''), 'Unknown')"
    );
});
