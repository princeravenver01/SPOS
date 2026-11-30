const kinds = ['cart', 'discount', 'customer'];

function keyFor(cashierId, kind) {
  return `spos_active_draft_${kind}_${cashierId ?? 'anon'}`;
}

export function readCashierDraft(storage, cashierId, kind, fallback) {
  try {
    const raw = storage.getItem(keyFor(cashierId, kind));
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function writeCashierDraft(storage, cashierId, kind, value) {
  const key = keyFor(cashierId, kind);
  if (value == null || (Array.isArray(value) && value.length === 0)) storage.removeItem(key);
  else storage.setItem(key, JSON.stringify(value));
}

export function clearCashierDraft(storage, cashierId) {
  for (const kind of kinds) storage.removeItem(keyFor(cashierId, kind));
}
