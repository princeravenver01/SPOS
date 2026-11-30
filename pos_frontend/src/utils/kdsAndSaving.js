export function createSaveGuard() {
  let saving = false;
  return {
    isSaving: () => saving,
    tryBegin: () => {
      if (saving) return false;
      saving = true;
      return true;
    },
    end: () => {
      saving = false;
    },
  };
}

export function removeServedKdsTicket(tickets = [], servedId) {
  return tickets.filter((t) => Number(t.id) !== Number(servedId));
}

export function resolvePersistentOrderItemId(targetItem, fallbackId) {
  return targetItem?.id ?? fallbackId;
}

export function hydrateReturnedOrderItems(items = []) {
  return items.map((item) => {
    const variantKey = item.variant_name || item.variantName || 'base';
    const mods = item.selected_modifiers || item.modifiers;
    const modKey = Array.isArray(mods) ? mods.map((m) => m.id || m.name).join(',') : '';
    return {
      ...item,
      cartItemId: item.cartItemId || `${item.id}_${variantKey}_${modKey}`,
    };
  });
}

export function withExpectedOrderVersion(payload, activeTicket) {
  return {
    ...payload,
    expected_updated_at: activeTicket?.updated_at || null,
  };
}

export function kdsStorageKey(branchId) {
  return `spos_kds_order_${branchId == null || branchId === '' ? 'unselected' : branchId}`;
}
