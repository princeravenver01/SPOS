export async function readJsonArray(response, label = 'API') {
    let payload;
    try {
        payload = await response.json();
    } catch {
        throw new Error(`${label} returned invalid JSON`);
    }

    if (!response.ok) {
        throw new Error(payload?.error || payload?.message || `${label} request failed (${response.status})`);
    }
    if (!Array.isArray(payload)) {
        throw new Error(`${label} returned an invalid list`);
    }
    return payload;
}

export function normalizeTax(tax) {
    return {
        ...tax,
        rateType: tax.rateType ?? tax.rate_type,
        calculationType: tax.calculationType ?? tax.calculation_type,
        dependsOnDining: Boolean(tax.dependsOnDining ?? tax.depends_on_dining)
    };
}

export function mergePageProduct(slotItem, products = []) {
    const current = (Array.isArray(products) ? products : []).find(
        product => Number(product.id) === Number(slotItem?.reference_id)
    );
    return current
        ? { ...slotItem, ...current, reference_id: slotItem.reference_id }
        : { ...slotItem, id: slotItem?.reference_id };
}

export function prepareCookieApiRequest(url, init = {}) {
    if (!(String(url || '').startsWith('/api') || String(url || '').includes('/api/'))) return init;
    const headers = new Headers(init.headers || {});
    headers.delete('Authorization');
    return { ...init, headers, credentials: 'include' };
}

export function isProductSellable(product) {
    if (!product || product.is_available === false || product.available === false) return false;
    if (!product.track_stock) return true;
    const variants = Array.isArray(product.generatedVariants) ? product.generatedVariants : [];
    if (variants.length > 0) {
        return variants.some((variant) => Number(variant.stock ?? variant.in_stock ?? 0) > 0);
    }
    return Number(product.in_stock ?? product.stock ?? product.quantity ?? 0) > 0;
}

export function isProductOutOfStock(product) {
    if (!product || !product.track_stock) return false;
    const variants = product.hasVariants && Array.isArray(product.generatedVariants)
        ? product.generatedVariants
        : [];
    if (variants.length > 0) {
        return variants.reduce((total, variant) => (
            total + Number(variant.stock ?? variant.in_stock ?? 0)
        ), 0) <= 0;
    }
    return Number(product.in_stock ?? product.stock ?? product.quantity ?? 0) <= 0;
}
