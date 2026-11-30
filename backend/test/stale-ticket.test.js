const assert = require('node:assert/strict');
const test = require('node:test');

const { isStaleTicketUpdate } = require('../lib/ticketTotals');

test('isStaleTicketUpdate detects when expected_updated_at is older than DB updated_at', () => {
  assert.equal(
    isStaleTicketUpdate('2026-11-26T10:00:05.000Z', '2026-11-26T10:00:00.000Z'),
    true,
  );
  assert.equal(
    isStaleTicketUpdate('2026-11-26T10:00:05.000Z', '2026-11-26T10:00:05.000Z'),
    false,
  );
  assert.equal(
    isStaleTicketUpdate('2026-11-26T10:00:05.000Z', null),
    true,
  );
});
