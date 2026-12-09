const DB_NAME = 'silingan_pos_offline_db';
const DB_VERSION = 1;
const QUEUE_STORE = 'offline_order_queue';
const CACHE_STORE = 'offline_entity_cache';
const LOCAL_QUEUE_KEY = 'silingan_pos_offline_queue';

function storage() {
  return typeof localStorage === 'undefined' ? null : localStorage;
}

function getLocalQueue() {
  try {
    const raw = storage()?.getItem(LOCAL_QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocalQueue(queue) {
  const target = storage();
  if (!target) throw new Error('No durable browser storage is available');
  target.setItem(LOCAL_QUEUE_KEY, JSON.stringify(queue));
}

function upsertLocalQueueItem(item) {
  const queue = getLocalQueue();
  const index = queue.findIndex((queued) => queued.client_order_uuid === item.client_order_uuid);
  if (index >= 0) queue[index] = item;
  else queue.push(item);
  saveLocalQueue(queue);
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const database = event.target.result;
      if (!database.objectStoreNames.contains(QUEUE_STORE)) {
        database.createObjectStore(QUEUE_STORE, { keyPath: 'client_order_uuid' });
      }
      if (!database.objectStoreNames.contains(CACHE_STORE)) {
        database.createObjectStore(CACHE_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestResult(request, fallback = null) {
  return new Promise((resolve) => {
    request.onsuccess = () => resolve(request.result ?? fallback);
    request.onerror = () => resolve(fallback);
  });
}

function transactionComplete(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
    transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
  });
}

export function createBrowserOfflineStore() {
  return {
    kind: 'browser',

    async initialize() {
      await openDatabase();
    },

    async putOrder(item) {
      try {
        const database = await openDatabase();
        if (!database) {
          upsertLocalQueueItem(item);
          return;
        }
        const transaction = database.transaction(QUEUE_STORE, 'readwrite');
        transaction.objectStore(QUEUE_STORE).put(item);
        await transactionComplete(transaction);
      } catch (error) {
        console.warn('IndexedDB write failed; using localStorage', error);
        upsertLocalQueueItem(item);
      }
    },

    async listOrders() {
      try {
        const database = await openDatabase();
        if (database) {
          const transaction = database.transaction(QUEUE_STORE, 'readonly');
          return await requestResult(transaction.objectStore(QUEUE_STORE).getAll(), getLocalQueue());
        }
      } catch {
        // Use the localStorage fallback below.
      }
      return getLocalQueue();
    },

    async removeOrder(clientUuid) {
      let removedFromIndexedDb = false;
      try {
        const database = await openDatabase();
        if (database) {
          const transaction = database.transaction(QUEUE_STORE, 'readwrite');
          transaction.objectStore(QUEUE_STORE).delete(clientUuid);
          await transactionComplete(transaction);
          removedFromIndexedDb = true;
        }
      } catch {
        // Also remove from the localStorage fallback below.
      }
      try {
        saveLocalQueue(getLocalQueue().filter((item) => item.client_order_uuid !== clientUuid));
      } catch (error) {
        if (!removedFromIndexedDb) throw error;
      }
    },

    async putEntity(key, data) {
      const record = { key, data, cached_at: new Date().toISOString() };
      try {
        const database = await openDatabase();
        if (database) {
          const transaction = database.transaction(CACHE_STORE, 'readwrite');
          transaction.objectStore(CACHE_STORE).put(record);
          await transactionComplete(transaction);
          return;
        }
      } catch {
        // Use the localStorage fallback below.
      }
      try {
        storage()?.setItem(`spos_cache_${key}`, JSON.stringify(record));
      } catch {}
    },

    async getEntity(key) {
      try {
        const database = await openDatabase();
        if (database) {
          const transaction = database.transaction(CACHE_STORE, 'readonly');
          const record = await requestResult(transaction.objectStore(CACHE_STORE).get(key));
          if (record) return record.data ?? null;
        }
      } catch {
        // Use the localStorage fallback below.
      }
      try {
        const raw = storage()?.getItem(`spos_cache_${key}`);
        return raw ? JSON.parse(raw).data ?? null : null;
      } catch {
        return null;
      }
    },
  };
}
