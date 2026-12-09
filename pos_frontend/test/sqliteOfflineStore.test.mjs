import assert from 'node:assert/strict';
import test from 'node:test';

import {
  SQLITE_DURABILITY_PRAGMAS,
  SQLITE_SCHEMA,
  createSqliteOfflineStore,
} from '../src/storage/sqliteOfflineStore.js';

test('SQLite schema creates durable order, cache, local order and sync metadata tables', () => {
  for (const table of ['offline_order_queue', 'offline_entity_cache', 'local_orders', 'sync_metadata']) {
    assert.match(SQLITE_SCHEMA, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.match(SQLITE_SCHEMA, /client_order_uuid TEXT PRIMARY KEY/);
  assert.match(SQLITE_SCHEMA, /payload_json TEXT NOT NULL/);
  assert.match(SQLITE_DURABILITY_PRAGMAS, /PRAGMA journal_mode = WAL/);
  assert.match(SQLITE_DURABILITY_PRAGMAS, /PRAGMA synchronous = FULL/);
});

test('SQLite order queue stores and restores the complete order payload', async () => {
  const calls = [];
  const order = {
    client_order_uuid: 'ord-native-1',
    offline_created_at: '2026-12-08T09:00:00.000Z',
    sync_attempts: 2,
    total_amount: 425,
    items: [{ product_id: 7, quantity: 2, price: 212.5 }],
  };
  const database = {
    execute: async (sql) => calls.push({ type: 'execute', sql }),
    run: async (sql, values) => calls.push({ type: 'run', sql, values }),
    query: async () => ({ values: [{ payload_json: JSON.stringify(order) }] }),
  };
  const store = createSqliteOfflineStore({
    openDatabase: async () => database,
    now: () => '2026-12-08T09:01:00.000Z',
  });

  await store.putOrder(order);
  const restored = await store.listOrders();

  assert.deepEqual(restored, [order]);
  assert.match(calls[0].sql, /PRAGMA journal_mode = WAL/);
  assert.match(calls[1].sql, /CREATE TABLE IF NOT EXISTS offline_order_queue/);
  assert.match(calls[2].sql, /INSERT INTO offline_order_queue/);
  assert.equal(calls[2].values[0], order.client_order_uuid);
  assert.equal(JSON.parse(calls[2].values[1]).total_amount, 425);
});

test('SQLite entity cache stores JSON and returns null for a missing key', async () => {
  let cachedRow = null;
  const database = {
    execute: async () => {},
    run: async (_sql, values) => {
      cachedRow = { key: values[0], data_json: values[1], cached_at: values[2] };
    },
    query: async (_sql, values) => ({
      values: cachedRow && cachedRow.key === values[0] ? [cachedRow] : [],
    }),
  };
  const store = createSqliteOfflineStore({
    openDatabase: async () => database,
    now: () => '2026-12-08T09:05:00.000Z',
  });

  await store.putEntity('products_1', [{ id: 1, name: 'Burger' }]);
  assert.deepEqual(await store.getEntity('products_1'), [{ id: 1, name: 'Burger' }]);
  assert.equal(await store.getEntity('missing'), null);
});

test('SQLite queue deletion targets only the acknowledged UUID', async () => {
  const calls = [];
  const database = {
    execute: async () => {},
    run: async (sql, values) => calls.push({ sql, values }),
    query: async () => ({ values: [] }),
  };
  const store = createSqliteOfflineStore({ openDatabase: async () => database });

  await store.removeOrder('ord-acknowledged');

  const deleteCall = calls.find((call) => /DELETE FROM offline_order_queue/.test(call.sql));
  assert.match(deleteCall.sql, /DELETE FROM offline_order_queue WHERE client_order_uuid = \?/);
  assert.deepEqual(deleteCall.values, ['ord-acknowledged']);
});
