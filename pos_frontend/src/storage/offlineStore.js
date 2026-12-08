import { createBrowserOfflineStore } from './browserOfflineStore.js';

let storePromise = null;

async function createPlatformStore() {
  const browserStore = createBrowserOfflineStore();
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { createNativeSqliteOfflineStore } = await import('./sqliteOfflineStore.js');
      const nativeStore = createNativeSqliteOfflineStore();
      await nativeStore.initialize();
      return nativeStore;
    }
  } catch (error) {
    console.error('Native SQLite could not be initialized; using browser storage', error);
  }
  return browserStore;
}

export function getOfflineStore() {
  if (!storePromise) storePromise = createPlatformStore();
  return storePromise;
}

export function setOfflineStoreForTests(store) {
  storePromise = store ? Promise.resolve(store) : null;
}

export async function getOfflineStorageKind() {
  return (await getOfflineStore()).kind;
}
