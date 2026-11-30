const assert = require('node:assert/strict');
const test = require('node:test');

const { validateKdsStatus, validateVoidAuditInput } = require('../lib/kdsVoid');

test('validateKdsStatus accepts pending and served only', () => {
  assert.equal(validateKdsStatus('pending'), 'pending');
  assert.equal(validateKdsStatus('served'), 'served');
  assert.throws(() => validateKdsStatus('invalid'), /Invalid KDS status/i);
});

test('validateVoidAuditInput requires a non-empty reason', () => {
  assert.throws(() => validateVoidAuditInput({ reason: '' }), /reason is required/i);
  const valid = validateVoidAuditInput({ reason: 'Customer changed mind', authorizedByName: 'Prince' });
  assert.equal(valid.reason, 'Customer changed mind');
  assert.equal(valid.authorizedByName, 'Prince');
});
