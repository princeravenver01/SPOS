import { getOfflineStore } from '../storage/offlineStore.js';

const CACHEABLE_PATHS = [
  '/api/products',
  '/api/categories',
  '/api/modifiers',
  '/api/discounts',
  '/api/taxes',
  '/api/payments',
  '/api/dining-options',
  '/api/settings',
  '/api/areas',
  '/api/tables',
  '/api/branches',
  '/api/pos_pages',
  '/api/pos-devices',
  '/api/orders/open',
  '/api/orders/history',
  '/api/shifts/current',
  '/api/auth/pos-users',
  '/api/auth/kds-branches',
];

function normalizedApiUrl(input) {
  const value = typeof input === 'string' ? input : input?.url || '';
  try {
    const parsed = new URL(value, 'https://pos.silingan.online');
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return value;
  }
}

export function isOfflineCacheableApiUrl(input) {
  const url = normalizedApiUrl(input);
  const path = url.split('?')[0];
  return CACHEABLE_PATHS.some((allowed) => path === allowed || path.startsWith(`${allowed}/`));
}

function cacheKey(input) {
  return `api_get:${normalizedApiUrl(input)}`;
}

async function cachedResponse(input) {
  const cached = await (await getOfflineStore()).getEntity(cacheKey(input));
  if (!cached) return null;
  return new Response(JSON.stringify(cached.body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'X-Silingan-Offline-Cache': '1',
      'X-Silingan-Cached-At': cached.cachedAt,
    },
  });
}

export async function fetchApiWithOfflineCache(
  input,
  init = {},
  { fetchImpl = fetch } = {}
) {
  const method = String(init.method || input?.method || 'GET').toUpperCase();
  const canUseCache = method === 'GET' && isOfflineCacheableApiUrl(input);

  if (!canUseCache) return fetchImpl(input, init);

  const browserReportsOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  if (browserReportsOffline) {
    const fallback = await cachedResponse(input);
    if (fallback) return fallback;
  }

  let response;
  try {
    response = await fetchImpl(input, init);
  } catch (error) {
    const fallback = await cachedResponse(input);
    if (fallback) return fallback;
    throw error;
  }

  if (response.ok) {
    try {
      const body = await response.clone().json();
      await (await getOfflineStore()).putEntity(cacheKey(input), {
        body,
        cachedAt: new Date().toISOString(),
      });
    } catch (error) {
      console.warn('Could not cache POS API response', error);
    }
    return response;
  }

  if (response.status >= 500) {
    const fallback = await cachedResponse(input);
    if (fallback) return fallback;
  }

  return response;
}
