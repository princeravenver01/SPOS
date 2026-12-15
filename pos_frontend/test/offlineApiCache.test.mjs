import assert from 'node:assert/strict';
import test from 'node:test';

import { setOfflineStoreForTests } from '../src/storage/offlineStore.js';
import { fetchApiWithOfflineCache, isOfflineCacheableApiUrl } from '../src/utils/offlineApiCache.js';

function createMemoryStore() {
  const entities = new Map();
  return {
    kind: 'memory',
    putEntity: async (key, value) => entities.set(key, value),
    getEntity: async (key) => entities.get(key) ?? null,
  };
}

test('only POS read models needed during service are cacheable', () => {
  assert.equal(isOfflineCacheableApiUrl('/api/products?branch_id=1'), true);
  assert.equal(isOfflineCacheableApiUrl('/api/orders/open?branch_id=1'), true);
  assert.equal(isOfflineCacheableApiUrl('/api/shifts/current?branch_id=1'), true);
  assert.equal(isOfflineCacheableApiUrl('/api/auth/kds-branches'), true);
  assert.equal(isOfflineCacheableApiUrl('/api/reports/sales'), false);
  assert.equal(isOfflineCacheableApiUrl('/api/auth/admin-users'), false);
});

test('successful GET is cached and restored after a network failure', async () => {
  setOfflineStoreForTests(createMemoryStore());
  const online = await fetchApiWithOfflineCache('/api/products?branch_id=1', {}, {
    fetchImpl: async () => new Response(JSON.stringify([{ id: 7, name: 'Burger' }]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }),
  });
  assert.deepEqual(await online.json(), [{ id: 7, name: 'Burger' }]);

  const offline = await fetchApiWithOfflineCache('/api/products?branch_id=1', {}, {
    fetchImpl: async () => { throw new Error('network down'); },
  });
  assert.equal(offline.status, 200);
  assert.equal(offline.headers.get('X-Silingan-Offline-Cache'), '1');
  assert.deepEqual(await offline.json(), [{ id: 7, name: 'Burger' }]);
  setOfflineStoreForTests(null);
});

test('mutating requests are never answered from stale cache', async () => {
  setOfflineStoreForTests(createMemoryStore());
  await assert.rejects(
    fetchApiWithOfflineCache('/api/orders/create', { method: 'POST' }, {
      fetchImpl: async () => { throw new Error('network down'); },
    }),
    /network down/
  );
  setOfflineStoreForTests(null);
});

test('authorization failures are returned instead of hidden by cached data', async () => {
  setOfflineStoreForTests(createMemoryStore());
  const response = await fetchApiWithOfflineCache('/api/products?branch_id=1', {}, {
    fetchImpl: async () => new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    }),
  });
  assert.equal(response.status, 401);
  setOfflineStoreForTests(null);
});
