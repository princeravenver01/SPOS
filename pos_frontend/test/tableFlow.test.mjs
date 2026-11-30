import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveOccupiedTableAction, canExecuteMoveOrMerge } from '../src/utils/tableFlow.js';

test('resolveOccupiedTableAction requires Add to existing or Cancel for non-empty cart', () => {
  assert.deepEqual(
    resolveOccupiedTableAction({ cartLength: 2, existingTickets: [{ id: 10 }], choice: 'cancel' }),
    { action: 'cancel' }
  );
  assert.deepEqual(
    resolveOccupiedTableAction({ cartLength: 2, existingTickets: [{ id: 10 }], choice: 'add_to_existing' }),
    { action: 'merge_into_existing', ticketId: 10 }
  );
});

test('canExecuteMoveOrMerge blocks execution without explicit confirmation', () => {
  assert.equal(canExecuteMoveOrMerge({ confirmed: false }), false);
  assert.equal(canExecuteMoveOrMerge({ confirmed: true }), true);
});
