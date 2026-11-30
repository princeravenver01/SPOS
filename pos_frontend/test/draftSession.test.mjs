import assert from 'node:assert/strict';
import test from 'node:test';

import { clearCashierDraft, readCashierDraft, writeCashierDraft } from '../src/utils/draftSession.js';

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

test('drafts are isolated per cashier and restored in the same tab', () => {
  const storage = memoryStorage();
  writeCashierDraft(storage, 10, 'cart', [{ id: 1 }]);
  writeCashierDraft(storage, 11, 'cart', [{ id: 2 }]);
  assert.deepEqual(readCashierDraft(storage, 10, 'cart', []), [{ id: 1 }]);
  assert.deepEqual(readCashierDraft(storage, 11, 'cart', []), [{ id: 2 }]);
});

test('logout clears every draft value for only the active cashier', () => {
  const storage = memoryStorage();
  writeCashierDraft(storage, 10, 'cart', [{ id: 1 }]);
  writeCashierDraft(storage, 10, 'discount', { id: 3 });
  writeCashierDraft(storage, 11, 'cart', [{ id: 2 }]);
  clearCashierDraft(storage, 10);
  assert.deepEqual(readCashierDraft(storage, 10, 'cart', []), []);
  assert.equal(readCashierDraft(storage, 10, 'discount', null), null);
  assert.deepEqual(readCashierDraft(storage, 11, 'cart', []), [{ id: 2 }]);
});
