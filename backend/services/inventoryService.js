class InventoryConflictError extends Error {
    constructor(message) {
        super(message);
        this.name = 'InventoryConflictError';
        this.code = 'INSUFFICIENT_STOCK';
        this.statusCode = 409;
    }
}

function itemIdentity(item) {
    return {
        productId: item.product_id || item.id,
        variantId: item.variant_id || null,
        quantity: Number.parseFloat(item.quantity || 1)
    };
}

async function loadTrackedProduct(connection, productId) {
    const [rows] = await connection.query(
        'SELECT track_stock, in_stock FROM products WHERE id = ? FOR UPDATE',
        [productId]
    );
    return rows[0] || null;
}

async function writeHistory(connection, { productId, branchId, employeeName, reason, adjustment, stockAfter }) {
    await connection.query(
        'INSERT INTO inventory_history (product_id, branch_id, employee_name, reason, adjustment, stock_after) VALUES (?, ?, ?, ?, ?, ?)',
        [productId, branchId || null, employeeName || 'POS Cashier', reason, adjustment, stockAfter]
    );
}

async function deductTrackedStock(connection, item, context = {}) {
    const { productId, variantId, quantity } = itemIdentity(item);
    if (!productId || !Number.isFinite(quantity) || quantity <= 0) {
        throw new InventoryConflictError('Invalid inventory item quantity');
    }

    const product = await loadTrackedProduct(connection, productId);
    if (!product || !product.track_stock) return { tracked: false, productId };

    let stockAfter;
    let historyReason = context.reason || 'POS sale';
    if (variantId) {
        const [variants] = await connection.query(
            'SELECT stock FROM product_variants WHERE id = ? AND product_id = ? FOR UPDATE',
            [variantId, productId]
        );
        const variant = variants[0];
        const available = Number.parseFloat(variant?.stock || 0);
        const label = item.variant_name || `variant #${variantId}`;
        if (!variant || available < quantity) {
            throw new InventoryConflictError(`${item.name || 'Item'} (${label}) has only ${Math.max(0, available)} in stock`);
        }
        const [result] = await connection.query(
            'UPDATE product_variants SET stock = stock - ? WHERE id = ? AND product_id = ? AND stock >= ?',
            [quantity, variantId, productId, quantity]
        );
        if (result.affectedRows !== 1) {
            throw new InventoryConflictError(`${item.name || 'Item'} (${label}) no longer has enough stock`);
        }
        stockAfter = available - quantity;
        historyReason += ` (${label})`;
    } else {
        const available = Number.parseFloat(product.in_stock || 0);
        if (available < quantity) {
            throw new InventoryConflictError(`${item.name || 'Item'} has only ${Math.max(0, available)} in stock`);
        }
        const [result] = await connection.query(
            'UPDATE products SET in_stock = in_stock - ? WHERE id = ? AND in_stock >= ?',
            [quantity, productId, quantity]
        );
        if (result.affectedRows !== 1) {
            throw new InventoryConflictError(`${item.name || 'Item'} no longer has enough stock`);
        }
        stockAfter = available - quantity;
    }

    await writeHistory(connection, {
        productId,
        branchId: context.branchId,
        employeeName: context.employeeName,
        reason: historyReason,
        adjustment: -quantity,
        stockAfter
    });
    return { tracked: true, productId, variantId, stockAfter };
}

async function restoreTrackedStock(connection, item, context = {}) {
    const { productId, variantId, quantity } = itemIdentity(item);
    const product = await loadTrackedProduct(connection, productId);
    if (!product || !product.track_stock) return { tracked: false, productId };

    let stockAfter;
    let historyReason = context.reason || 'POS refund';
    if (variantId) {
        const [variants] = await connection.query(
            'SELECT stock FROM product_variants WHERE id = ? AND product_id = ? FOR UPDATE',
            [variantId, productId]
        );
        if (!variants[0]) return { tracked: false, productId };
        stockAfter = Number.parseFloat(variants[0].stock || 0) + quantity;
        await connection.query(
            'UPDATE product_variants SET stock = stock + ? WHERE id = ? AND product_id = ?',
            [quantity, variantId, productId]
        );
        historyReason += ` (variant #${variantId})`;
    } else {
        stockAfter = Number.parseFloat(product.in_stock || 0) + quantity;
        await connection.query('UPDATE products SET in_stock = in_stock + ? WHERE id = ?', [quantity, productId]);
    }

    await writeHistory(connection, {
        productId,
        branchId: context.branchId,
        employeeName: context.employeeName,
        reason: historyReason,
        adjustment: quantity,
        stockAfter
    });
    return { tracked: true, productId, variantId, stockAfter };
}

module.exports = { deductTrackedStock, restoreTrackedStock, InventoryConflictError };
