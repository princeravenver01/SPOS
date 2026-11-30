import test from 'node:test';
import assert from 'node:assert/strict';

import { appendReportParams, toManilaDateInput } from '../src/utils/reportFilters.js';

test('toManilaDateInput uses the Philippine calendar day at UTC rollover', () => {
    assert.equal(toManilaDateInput(new Date('2026-11-06T16:05:00.000Z')), '2026-11-07');
});

test('appendReportParams omits branchId for All Branches', () => {
    assert.equal(
        appendReportParams('/api/reports/sales-summary', { startDate: '2026-11-01', endDate: '2026-11-07', branchId: 'all' }),
        '/api/reports/sales-summary?startDate=2026-11-01&endDate=2026-11-07'
    );
});

test('appendReportParams includes an explicitly selected branch', () => {
    assert.equal(
        appendReportParams('/api/reports/shifts', { startDate: '2026-11-01', endDate: '2026-11-07', branchId: '2' }),
        '/api/reports/shifts?startDate=2026-11-01&endDate=2026-11-07&branchId=2'
    );
});
