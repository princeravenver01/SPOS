function buildCurrentShiftLookup({ branchId, cashierId, posDeviceId }) {
    const salesScope = `
        o.branch_id <=> s.branch_id
        AND o.created_at >= s.opened_at
        AND o.created_at < COALESCE(s.closed_at, CURRENT_TIMESTAMP)
        AND o.status IN ('paid', 'refunded')
        AND (s.pos_device_id IS NULL OR o.pos_device_id = s.pos_device_id OR (o.pos_device_id IS NULL AND o.user_id = s.cashier_id))`;
    let sql = `SELECT s.*,
        COALESCE((SELECT SUM(COALESCE(o.gross_amount, o.total_amount + COALESCE(o.discount_amount, 0))) FROM orders o WHERE ${salesScope}), 0) AS gross_sales,
        COALESCE((SELECT SUM(COALESCE(o.refund_amount, 0)) FROM orders o WHERE ${salesScope}), 0) AS refunds,
        COALESCE((SELECT SUM(COALESCE(o.discount_amount, 0)) FROM orders o WHERE ${salesScope}), 0) AS discounts,
        COALESCE((SELECT SUM(o.total_amount - COALESCE(o.refund_amount, 0)) FROM orders o WHERE ${salesScope}), 0) AS net_sales
        FROM pos_shifts s WHERE s.status = "open"`;
    const params = [];

    if (branchId) {
        sql += ' AND s.branch_id = ?';
        params.push(branchId);
    }

    if (posDeviceId) {
        sql += ' AND (s.pos_device_id = ?';
        params.push(posDeviceId);
        if (cashierId) {
            sql += ' OR (s.pos_device_id IS NULL AND s.cashier_id = ?))';
            params.push(cashierId);
        } else {
            sql += ')';
        }
        sql += ' ORDER BY CASE WHEN s.pos_device_id = ? THEN 0 ELSE 1 END, s.opened_at DESC LIMIT 1';
        params.push(posDeviceId);
    } else {
        if (cashierId) {
            sql += ' AND s.cashier_id = ?';
            params.push(cashierId);
        }
        sql += ' ORDER BY s.opened_at DESC LIMIT 1';
    }

    return { sql, params };
}

module.exports = { buildCurrentShiftLookup };
