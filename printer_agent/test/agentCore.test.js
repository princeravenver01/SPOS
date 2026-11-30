const assert = require('node:assert/strict');
const test = require('node:test');

const { IdempotencyStore, validatePrintJob } = require('../lib/agentCore');

test('print agent accepts private printer addresses and rejects public destinations', () => {
  assert.equal(validatePrintJob({ idempotency_key: 'a', host: '192.168.1.20', port: 9100, data_base64: 'WA==' }).valid, true);
  assert.equal(validatePrintJob({ idempotency_key: 'b', host: '8.8.8.8', port: 9100, data_base64: 'WA==' }).valid, false);
});

test('print agent suppresses a retried job inside the idempotency window', () => {
  const store = new IdempotencyStore(60_000);
  assert.equal(store.has('order-1'), false);
  store.record('order-1');
  assert.equal(store.has('order-1'), true);
});
