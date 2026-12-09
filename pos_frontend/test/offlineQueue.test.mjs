import assert from 'node:assert/strict';
import test from 'node:test';

// Mock browser globals for Node test runner
const storage = new Map();
globalThis.localStorage = {
  getItem: (k) => storage.get(k) ?? null,
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
globalThis.window = {
  dispatchEvent: () => {},
  CustomEvent: class CustomEvent {
    constructor(name) {
      this.type = name;
    }
  },
};
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true },
  configurable: true,
});

const {
  queueOfflineOrder,
  syncOfflineOrders,
  getOfflineOrders,
  submitOrderWithOfflineFallback,
} = await import('../src/utils/offlineQueue.js');
const { setOfflineStoreForTests } = await import('../src/storage/offlineStore.js');

test('submission creates the UUID before the first request and reuses it after a lost response', async () => {
  storage.clear();
  let sentUuid = null;
  const result = await submitOrderWithOfflineFallback({
    url: '/api/orders/create',
    payload: { items: [{ id: 1, quantity: 1, price: 100 }], total_amount: 100 },
    fetchImpl: async (_url, options) => {
      sentUuid = JSON.parse(options.body).client_order_uuid;
      const alreadyDurable = await getOfflineOrders();
      assert.equal(alreadyDurable.length, 1);
      assert.equal(alreadyDurable[0].client_order_uuid, sentUuid);
      throw new Error('response lost');
    },
  });

  assert.match(sentUuid, /^(ord_|off_)/);
  assert.equal(result.offline, true);
  assert.equal(result.payload.client_order_uuid, sentUuid);
  const queued = await getOfflineOrders();
  assert.equal(queued.length, 1);
  assert.equal(queued[0].client_order_uuid, sentUuid);
});

test('online submission is saved locally before fetch and removed only after acknowledgement', async () => {
  storage.clear();
  const result = await submitOrderWithOfflineFallback({
    url: '/api/orders/create',
    payload: { client_order_uuid: 'local-first-ack', items: [], total_amount: 50 },
    fetchImpl: async () => {
      assert.equal((await getOfflineOrders()).length, 1);
      return {
        ok: true,
        status: 201,
        json: async () => ({ success: true, orderId: 91 }),
      };
    },
  });

  assert.equal(result.offline, false);
  assert.equal(result.locallyPersisted, true);
  assert.equal((await getOfflineOrders()).length, 0);
});

test('a failed durable write prevents the server request and cannot report a false sale', async () => {
  storage.clear();
  let fetchCount = 0;
  setOfflineStoreForTests({
    kind: 'test',
    putOrder: async () => { throw new Error('disk full'); },
    listOrders: async () => [],
    removeOrder: async () => {},
  });

  try {
    await assert.rejects(
      submitOrderWithOfflineFallback({
        url: '/api/orders/create',
        payload: { items: [], total_amount: 25 },
        fetchImpl: async () => { fetchCount++; },
      }),
      /disk full/
    );
    assert.equal(fetchCount, 0);
  } finally {
    setOfflineStoreForTests(null);
  }
});

test('server 5xx responses are queued with the original UUID', async () => {
  storage.clear();
  const result = await submitOrderWithOfflineFallback({
    url: '/api/orders/create',
    payload: { client_order_uuid: 'retry-same-uuid', items: [], total_amount: 0 },
    fetchImpl: async () => ({
      ok: false,
      status: 503,
      json: async () => ({ error: 'temporarily unavailable' }),
    }),
  });

  assert.equal(result.offline, true);
  assert.equal((await getOfflineOrders())[0].client_order_uuid, 'retry-same-uuid');
});

test('queue upserts repeated UUIDs instead of creating duplicate local jobs', async () => {
  storage.clear();
  await queueOfflineOrder({ client_order_uuid: 'same-operation', total_amount: 100 });
  await queueOfflineOrder({ client_order_uuid: 'same-operation', total_amount: 125 });
  const queued = await getOfflineOrders();
  assert.equal(queued.length, 1);
  assert.equal(queued[0].total_amount, 125);
});

test('queued open ticket edit syncs as PUT /api/orders/:id, never POST /checkout', async () => {
  storage.clear();
  const requests = [];
  globalThis.fetch = async (url, opts) => {
    requests.push({ url, method: opts.method, body: JSON.parse(opts.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    };
  };

  const item = await queueOfflineOrder({
    active_open_ticket_id: 37,
    queue_action: 'update_ticket',
    client_order_uuid: 'pre-gen-uuid-37',
    items: [{ product_id: 1, quantity: 3, price: 100 }],
    total_amount: 300,
  });

  assert.equal(item.client_order_uuid, 'pre-gen-uuid-37');

  const result = await syncOfflineOrders();
  assert.equal(result.synced, 1);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/api/orders/37');
  assert.equal(requests[0].method, 'PUT');
});

test('syncOfflineOrders prevents concurrent sync runs on the same device', async () => {
  storage.clear();
  let fetchCount = 0;
  globalThis.fetch = async () => {
    fetchCount++;
    await new Promise((r) => setTimeout(r, 30));
    return {
      ok: true,
      status: 201,
      json: async () => ({ success: true }),
    };
  };

  await queueOfflineOrder({
    client_order_uuid: 'concurrent-uuid-1',
    queue_action: 'create_order',
    items: [{ product_id: 1, quantity: 1, price: 100 }],
    total_amount: 100,
  });

  const [r1, r2] = await Promise.all([syncOfflineOrders(), syncOfflineOrders()]);
  assert.equal(fetchCount, 1);
  assert.equal(r1.synced + r2.synced, 1);
  const remaining = await getOfflineOrders();
  assert.equal(remaining.length, 0);
});

test('offline order is printed exactly after successful server sync before leaving the queue', async () => {
  storage.clear();
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return {
      ok: true,
      status: url.includes('auto-route') ? 200 : 201,
      json: async () => url.includes('auto-route')
        ? ({ success: true, results: {} })
        : ({ success: true, orderId: 77 }),
    };
  };
  await queueOfflineOrder({
    client_order_uuid: 'offline-print-77',
    items: [{ id: 1, quantity: 1, price: 100 }],
    total_amount: 100,
    print_on_sync: {
      branch_id: 1,
      order: { id: null, items: [{ id: 1, quantity: 1 }] },
      receipt: { orderId: null, total_amount: 100 },
    },
  });

  const result = await syncOfflineOrders();
  assert.equal(result.synced, 1);
  assert.deepEqual(requests.map((request) => request.url), ['/api/orders/create', '/api/printers/auto-route']);
  assert.equal(requests[1].body.order.id, 77);
  assert.equal(requests[1].body.receipt.orderId, 77);
  assert.equal((await getOfflineOrders()).length, 0);
});
