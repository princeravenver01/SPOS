const test = require('node:test');
const assert = require('node:assert/strict');

const { addBranchPredicate, manilaDateSql } = require('../lib/reportFilters');

test('manilaDateSql converts UTC timestamps before extracting the business date', () => {
    assert.equal(
        manilaDateSql('o.created_at'),
        "DATE(CONVERT_TZ(o.created_at, '+00:00', '+08:00'))"
    );
});

test('addBranchPredicate leaves All Branches queries unchanged', () => {
    const result = addBranchPredicate('WHERE DATE(o.created_at) >= ?', ['2026-11-01'], 'all', 'o');
    assert.deepEqual(result, {
        whereClause: 'WHERE DATE(o.created_at) >= ?',
        params: ['2026-11-01']
    });
});

test('addBranchPredicate appends the selected branch after existing parameters', () => {
    const result = addBranchPredicate('WHERE DATE(o.created_at) >= ?', ['2026-11-01'], '2', 'o');
    assert.deepEqual(result, {
        whereClause: 'WHERE DATE(o.created_at) >= ? AND o.branch_id = ?',
        params: ['2026-11-01', '2']
    });
});

test('addBranchPredicate supports shift aliases', () => {
    const result = addBranchPredicate('WHERE 1=1', [], '1', 's');
    assert.equal(result.whereClause, 'WHERE 1=1 AND s.branch_id = ?');
    assert.deepEqual(result.params, ['1']);
});
