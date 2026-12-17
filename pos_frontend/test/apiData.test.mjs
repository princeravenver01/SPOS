import test from 'node:test';
import assert from 'node:assert/strict';

import { isProductOutOfStock, isProductSellable, mergePageProduct, normalizeTax, prepareCookieApiRequest, readJsonArray } from '../src/utils/apiData.js';

test('readJsonArray returns a valid JSON array', async () => {
    const response = new Response(JSON.stringify([{ id: 13, name: 'Cheese Burger' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
    });

    assert.deepEqual(await readJsonArray(response, 'products'), [{ id: 13, name: 'Cheese Burger' }]);
});

test('readJsonArray rejects an object error payload instead of passing it to array consumers', async () => {
    const response = new Response(JSON.stringify({ error: 'Database error' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
    });

    await assert.rejects(() => readJsonArray(response, 'products'), /products returned an invalid list/);
});

test('readJsonArray includes an API error message for non-OK responses', async () => {
    const response = new Response(JSON.stringify({ error: 'Backend unavailable' }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
    });

    await assert.rejects(() => readJsonArray(response, 'products'), /Backend unavailable/);
});

test('normalizeTax exposes consistent camelCase and snake_case tax fields', () => {
    assert.deepEqual(normalizeTax({
        id: 3,
        name: 'VAT 12',
        rate: '12.00',
        rate_type: '%',
        calculation_type: 'included',
        depends_on_dining: 0
    }), {
        id: 3,
        name: 'VAT 12',
        rate: '12.00',
        rate_type: '%',
        calculation_type: 'included',
        depends_on_dining: 0,
        rateType: '%',
        calculationType: 'included',
        dependsOnDining: false
    });
});

test('mergePageProduct keeps slot identity but uses the freshly loaded product data', () => {
    assert.deepEqual(
        mergePageProduct(
            { type: 'product', reference_id: 9, name: 'Old name', price: 10, in_stock: 1, grid_index: 4 },
            [{ id: 9, name: 'Fresh name', price: 25, in_stock: 8, track_stock: true }]
        ),
        {
            type: 'product', reference_id: 9, name: 'Fresh name', price: 25, in_stock: 8,
            grid_index: 4, id: 9, track_stock: true
        }
    );
});

test('API requests use the HTTP-only session cookie and discard stale bearer tokens', () => {
    const result = prepareCookieApiRequest('/api/products', {
        headers: { Authorization: 'Bearer stale-token', 'X-Request-ID': 'abc' }
    });

    assert.equal(result.credentials, 'include');
    assert.equal(result.headers.has('Authorization'), false);
    assert.equal(result.headers.get('X-Request-ID'), 'abc');
});

test('unavailable products cannot be sold even when they have stock', () => {
    assert.equal(isProductSellable({ is_available: false, track_stock: true, in_stock: 10 }), false);
    assert.equal(isProductSellable({ is_available: true, track_stock: true, in_stock: 0 }), false);
    assert.equal(isProductSellable({ is_available: true, track_stock: false, in_stock: 0 }), true);
});

test('stock state is calculated consistently for ordinary and variant products', () => {
    assert.equal(isProductOutOfStock({ track_stock: true, in_stock: 0 }), true);
    assert.equal(isProductOutOfStock({ track_stock: true, in_stock: 3 }), false);
    assert.equal(isProductOutOfStock({
        track_stock: true,
        hasVariants: true,
        generatedVariants: [{ stock: 0 }, { stock: 0 }]
    }), true);
    assert.equal(isProductOutOfStock({
        track_stock: true,
        hasVariants: true,
        generatedVariants: [{ stock: 0 }, { stock: 2 }]
    }), false);
    assert.equal(isProductOutOfStock({ track_stock: false, in_stock: 0 }), false);
});
