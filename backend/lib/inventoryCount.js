function normalizeCountUpdates(items = []) {
    if (!Array.isArray(items)) {
        throw new Error('Inventory count items must be an array.');
    }

    return items.map(item => {
        const id = Number(item?.id);
        if (!Number.isInteger(id) || id <= 0) {
            throw new Error('Every inventory count row requires a valid item id.');
        }

        const raw = item.counted_stock;
        if (raw === '' || raw === null || raw === undefined) {
            return { id, countedStock: null };
        }

        const countedStock = Number(raw);
        if (!Number.isFinite(countedStock)) {
            throw new Error('Counted stock must be a number.');
        }
        if (countedStock < 0) {
            throw new Error('Counted stock cannot be negative.');
        }
        return { id, countedStock };
    });
}

module.exports = { normalizeCountUpdates };
