import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeTax } from '../src/utils/taxData.js';

test('normalizeTax converts persisted snake_case tax fields for the settings UI', () => {
    const tax = normalizeTax({
        id: 3,
        name: 'VAT 12',
        rate: '12.00',
        rate_type: '%',
        calculation_type: 'included',
        depends_on_dining: 0
    });

    assert.equal(tax.rateType, '%');
    assert.equal(tax.calculationType, 'included');
    assert.equal(tax.dependsOnDining, false);
});
