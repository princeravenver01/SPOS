import assert from 'node:assert/strict';
import test from 'node:test';
import { createSaveGuard, kdsStorageKey, removeServedKdsTicket, hydrateReturnedOrderItems, resolvePersistentOrderItemId, withExpectedOrderVersion } from '../src/utils/kdsAndSaving.js';

test('createSaveGuard prevents double-submit until end() is called', () => {
  const guard = createSaveGuard();
  assert.equal(guard.tryBegin(), true);
  assert.equal(guard.isSaving(), true);
  assert.equal(guard.tryBegin(), false);
  guard.end();
  assert.equal(guard.isSaving(), false);
  assert.equal(guard.tryBegin(), true);
});

test('removeServedKdsTicket removes served ticket from open list', () => {
  const tickets = [{ id: 1, ticket_name: 'T1' }, { id: 2, ticket_name: 'T2' }];
  assert.deepEqual(removeServedKdsTicket(tickets, 1).map((t) => t.id), [2]);
});

test('resolvePersistentOrderItemId sends persistent order_items.id instead of composite cartItemId', () => {
  const item = { id: 501, cartItemId: '501_Large_1', product_id: 10 };
  assert.equal(resolvePersistentOrderItemId(item, '501_Large_1'), 501);
});

test('hydrateReturnedOrderItems assigns unique composite cartItemId while keeping persistent id', () => {
  const hydrated = hydrateReturnedOrderItems([
    { id: 501, product_id: 10, variant_name: 'Large', selected_modifiers: [{ id: 1, name: 'Extra Cheese' }] },
    { id: 502, product_id: 10, variant_name: 'Small', modifiers: [] }
  ]);
  assert.equal(hydrated[0].id, 501);
  assert.equal(hydrated[0].cartItemId, '501_Large_1');
  assert.equal(hydrated[1].cartItemId, '502_Small_');
});

test('ticket updates carry the version that was originally loaded', () => {
  assert.deepEqual(
    withExpectedOrderVersion({ total_amount: 200 }, { updated_at: '2026-11-30T01:02:03.000Z' }),
    { total_amount: 200, expected_updated_at: '2026-11-30T01:02:03.000Z' }
  );
});

test('KDS custom ordering is keyed by the selected branch', () => {
  assert.equal(kdsStorageKey(12), 'spos_kds_order_12');
  assert.equal(kdsStorageKey(null), 'spos_kds_order_unselected');
});
