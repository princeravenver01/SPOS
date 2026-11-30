function branchPerformanceQuery() {
    return `
        SELECT
            b.id as branch_id,
            b.name as branch_name,
            IFNULL(order_totals.transactions_today, 0) as transactions_today,
            IFNULL(order_totals.gross_sales_today, 0) as gross_sales_today,
            IFNULL(item_totals.items_sold_today, 0) as items_sold_today,
            IFNULL(product_totals.total_products, 0) as total_products,
            IFNULL(product_totals.low_stock_alerts, 0) as low_stock_alerts
        FROM branches b
        LEFT JOIN (
            SELECT branch_id,
                   COUNT(*) as transactions_today,
                   SUM(gross_amount) as gross_sales_today
            FROM orders
            WHERE status IN ('paid', 'refunded')
              AND DATE(CONVERT_TZ(created_at, '+00:00', '+08:00')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'))
            GROUP BY branch_id
        ) order_totals ON order_totals.branch_id = b.id
        LEFT JOIN (
            SELECT o.branch_id, SUM(oi.quantity) as items_sold_today
            FROM orders o
            JOIN order_items oi ON oi.order_id = o.id
            WHERE o.status IN ('paid', 'refunded')
              AND DATE(CONVERT_TZ(o.created_at, '+00:00', '+08:00')) = DATE(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+08:00'))
            GROUP BY o.branch_id
        ) item_totals ON item_totals.branch_id = b.id
        LEFT JOIN (
            SELECT
                p.branch_id,
                COUNT(*) as total_products,
                SUM(CASE
                    WHEN p.track_stock = 1
                     AND (CASE WHEN IFNULL(v.variant_count, 0) > 0 THEN v.variant_stock ELSE p.in_stock END) <= p.low_stock
                    THEN 1 ELSE 0
                END) as low_stock_alerts
            FROM products p
            LEFT JOIN (
                SELECT product_id, COUNT(*) as variant_count, IFNULL(SUM(stock), 0) as variant_stock
                FROM product_variants
                GROUP BY product_id
            ) v ON v.product_id = p.id
            GROUP BY p.branch_id
        ) product_totals ON product_totals.branch_id = b.id
        ORDER BY b.id ASC
    `;
}

module.exports = { branchPerformanceQuery };
