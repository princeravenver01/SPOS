// Offline Storage & Sync Engine for Silingan POS
// Built for high resilience: enables continuous local checkout & ticket saving when internet is disconnected.
import { getOfflineStore } from '../storage/offlineStore.js';

export function generateClientOrderUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        return 'ord_' + crypto.randomUUID();
    }
    return 'off_' + Date.now() + '_' + Math.random().toString(36).substring(2, 9);
}

export async function submitOrderWithOfflineFallback({
    url,
    method = 'POST',
    payload,
    fetchImpl = fetch,
}) {
    const preparedPayload = {
        ...payload,
        client_order_uuid: payload?.client_order_uuid || generateClientOrderUuid(),
        offline_created_at: payload?.offline_created_at || new Date().toISOString(),
    };

    // Write-ahead rule: the device must durably own the exact operation before
    // any server request starts. If this write fails, throw and leave the cart
    // untouched rather than presenting a sale that exists nowhere.
    const queued = await queueOfflineOrder(preparedPayload);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
            response: null,
            data: { success: true, orderId: queued.client_order_uuid, is_offline: true },
            offline: true,
            locallyPersisted: true,
            payload: queued,
        };
    }

    try {
        const response = await fetchImpl(url, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(preparedPayload),
        });
        let data = {};
        try { data = await response.json(); } catch { data = {}; }
        if (response.status < 500) {
            // A non-5xx response proves that the server received and decided
            // the request. Accepted operations leave the pending queue only
            // after that acknowledgement; rejected operations keep the cart in
            // the UI and do not become automatic background retries.
            await removeOfflineOrder(queued.client_order_uuid);
            return {
                response,
                data,
                offline: false,
                locallyPersisted: true,
                payload: queued,
            };
        }
    } catch {
        // The request may have reached the server. Queue the exact same UUID so
        // a replay resolves to the original order instead of inserting another.
    }

    return {
        response: null,
        data: { success: true, orderId: queued.client_order_uuid, is_offline: true },
        offline: true,
        locallyPersisted: true,
        payload: queued,
    };
}

/**
 * Queue an order locally when network fails or client is offline
 */
export async function queueOfflineOrder(orderPayload) {
    const clientUuid = orderPayload?.client_order_uuid || generateClientOrderUuid();
    const item = {
        ...orderPayload,
        client_order_uuid: clientUuid,
        offline_created_at: orderPayload?.offline_created_at || new Date().toISOString(),
        sync_attempts: orderPayload?.sync_attempts || 0
    };

    const store = await getOfflineStore();
    await store.putOrder(item);

    notifyQueueChanged();
    return item;
}

/**
 * Retrieve all pending offline orders
 */
export async function getOfflineOrders() {
    return (await getOfflineStore()).listOrders();
}

/**
 * Remove an order from queue once successfully synced to backend
 */
export async function removeOfflineOrder(clientUuid) {
    await (await getOfflineStore()).removeOrder(clientUuid);
    notifyQueueChanged();
}

let activeSyncPromise = null;

function resolveSyncRequest(order) {
    if (order.active_open_ticket_id) {
        const isUpdate =
            order.queue_action === 'update_ticket' ||
            (order.queue_action !== 'checkout_ticket' && order.status === 'open');
        if (isUpdate) {
            return {
                url: `/api/orders/${order.active_open_ticket_id}`,
                method: 'PUT'
            };
        }
        return {
            url: `/api/orders/${order.active_open_ticket_id}/checkout`,
            method: 'POST'
        };
    }
    return {
        url: '/api/orders/create',
        method: 'POST'
    };
}

/**
 * Sync all pending offline orders to the backend (locked to one run per device)
 */
export async function syncOfflineOrders() {
    if (activeSyncPromise) {
        return { synced: 0, pending: (await getOfflineOrders()).length, skipped: true };
    }

    activeSyncPromise = (async () => {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
            return { synced: 0, pending: (await getOfflineOrders()).length, error: 'Still offline' };
        }

        const orders = await getOfflineOrders();
        if (orders.length === 0) {
            return { synced: 0, pending: 0 };
        }

        let syncedCount = 0;
        const errors = [];

        for (const order of orders) {
            try {
                const { url: targetUrl, method } = resolveSyncRequest(order);

                const res = await fetch(targetUrl, {
                    method,
                    headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ...order,
                    is_offline_sync: true,
                    offline_synced_at: new Date().toISOString()
                })
            });

            if (res.ok) {
                const data = await res.json();
                if (data.success || res.status === 200 || res.status === 201) {
                    if (order.print_on_sync) {
                        const syncedOrderId = data.orderId ?? data.order?.id ?? order.print_on_sync.order?.id ?? null;
                        const printPayload = {
                            ...order.print_on_sync,
                            ...(order.print_on_sync.order ? {
                                order: {
                                    ...order.print_on_sync.order,
                                    id: syncedOrderId,
                                }
                            } : {}),
                            ...(order.print_on_sync.receipt ? {
                                receipt: {
                                    ...order.print_on_sync.receipt,
                                    orderId: syncedOrderId,
                                }
                            } : {}),
                        };
                        await fetch('/api/printers/auto-route', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(printPayload),
                        });
                    }
                    await removeOfflineOrder(order.client_order_uuid);
                    syncedCount++;
                } else {
                    errors.push({ id: order.client_order_uuid, error: data.error });
                }
            } else {
                errors.push({ id: order.client_order_uuid, status: res.status });
            }
        } catch (err) {
            console.error('Failed to sync order:', order.client_order_uuid, err);
            errors.push({ id: order.client_order_uuid, error: err.message });
            break; // Stop loop if network dropped again
        }
    }

        notifyQueueChanged();
        return { synced: syncedCount, pending: (await getOfflineOrders()).length, errors };
    })();

    try {
        return await activeSyncPromise;
    } finally {
        activeSyncPromise = null;
    }
}

let syncTimerId = null;
export function startOfflineSyncTimer(intervalMs = 5000) {
    if (syncTimerId !== null) return () => {};
    syncTimerId = setInterval(() => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
            syncOfflineOrders().catch(() => {});
        }
    }, intervalMs);
    return () => {
        if (syncTimerId !== null) {
            clearInterval(syncTimerId);
            syncTimerId = null;
        }
    };
}

/**
 * Cache menu / products locally so cashiers can browse when connection drops
 */
export async function cacheEntity(key, data) {
    await (await getOfflineStore()).putEntity(key, data);
}

export async function getCachedEntity(key) {
    return (await getOfflineStore()).getEntity(key);
}

function notifyQueueChanged() {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('silingan_offline_queue_changed'));
    }
}
