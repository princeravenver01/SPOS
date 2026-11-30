const express = require('express');
const router = express.Router();
const db = require('../db');
const { addBranchPredicate, manilaDateSql } = require('../lib/reportFilters');
const { finalizedOrdersWhere } = require('../lib/reportOrders');
const { discountNameSql, paymentMethodSql } = require('../lib/reportLabels');
const { calculateTaxReport } = require('../lib/taxReport');

const applyReportBranch = (req, whereClause, params, alias = 'o') =>
    addBranchPredicate(whereClause, params, req.query.branchId, alias);

// GET /api/reports/sales-summary
router.get('/sales-summary', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            // Build where clause
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            // 1. Get Totals
            const totalsQuery = `
                SELECT 
                    IFNULL(SUM(o.gross_amount), 0) as gross_sales,
                    IFNULL(SUM(o.refund_amount), 0) as refunds,
                    IFNULL(SUM(o.discount_amount), 0) as discounts,
                    IFNULL(SUM(o.net_amount - IFNULL(o.refund_amount, 0)), 0) as net_sales
                FROM orders o
                ${whereClause}
            `;
            const [totalsResult] = await connection.execute(totalsQuery, params);
            let totals = totalsResult[0];

            // 2. Get COGS
            const cogsQuery = `
                SELECT 
                    IFNULL(SUM(oi.cost_at_time * oi.quantity), 0) as cogs
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                ${whereClause}
            `;
            const [cogsResult] = await connection.execute(cogsQuery, params);
            totals.cogs = cogsResult[0].cogs;
            totals.gross_profit = Number(totals.net_sales) - Number(totals.cogs);

            // 3. Get Chart Data (Grouped by Date)
            const chartQuery = `
                SELECT 
                    DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d') as date,
                    IFNULL(SUM(o.gross_amount), 0) as gross_sales,
                    IFNULL(SUM(o.refund_amount), 0) as refunds,
                    IFNULL(SUM(o.discount_amount), 0) as discounts,
                    IFNULL(SUM(o.net_amount - IFNULL(o.refund_amount, 0)), 0) as net_sales
                FROM orders o
                ${whereClause}
                GROUP BY DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d')
                ORDER BY date ASC
            `;
            const [chartDataResult] = await connection.execute(chartQuery, params);

            // Fetch COGS per day to calculate daily gross profit
            const cogsChartQuery = `
                SELECT 
                    DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d') as date,
                    IFNULL(SUM(oi.cost_at_time * oi.quantity), 0) as cogs
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                ${whereClause}
                GROUP BY DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d')
            `;
            const [cogsChartResult] = await connection.execute(cogsChartQuery, params);
            
            // Map COGS into chartData
            const chartData = chartDataResult.map(day => {
                const cogsData = cogsChartResult.find(c => c.date === day.date) || { cogs: 0 };
                return {
                    ...day,
                    cogs: cogsData.cogs,
                    gross_profit: Number(day.net_sales) - Number(cogsData.cogs)
                };
            });

            res.json({
                success: true,
                totals: totals,
                chartData: chartData
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales summary:", error);
        res.status(500).json({ error: "Failed to fetch sales summary." });
    }
});

// GET /api/reports/sales-summary/daily-detail
router.get('/sales-summary/daily-detail', async (req, res) => {
    try {
        const { date, employeeId } = req.query;
        if (!date) {
            return res.status(400).json({ error: "Date is required" });
        }
        let connection = await db.getConnection();

        try {
            let whereClause = `${finalizedOrdersWhere('o')} AND ${manilaDateSql('o.created_at')} = ?`;
            let params = [date];

            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            // 1. Get Summary for this day
            const [summaryRows] = await connection.execute(`
                SELECT 
                    COUNT(o.id) as total_orders,
                    IFNULL(SUM(o.gross_amount), 0) as gross_sales,
                    IFNULL(SUM(o.refund_amount), 0) as refunds,
                    IFNULL(SUM(o.discount_amount), 0) as discounts,
                    IFNULL(SUM(o.net_amount - IFNULL(o.refund_amount, 0)), 0) as net_sales
                FROM orders o
                ${whereClause}
            `, params);

            // 2. Get COGS for this day
            const [cogsRows] = await connection.execute(`
                SELECT IFNULL(SUM(oi.cost_at_time * oi.quantity), 0) as cogs
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                ${whereClause}
            `, params);

            const daySummary = summaryRows[0] || {};
            daySummary.cogs = cogsRows[0]?.cogs || 0;
            daySummary.gross_profit = Number(daySummary.net_sales || 0) - Number(daySummary.cogs || 0);

            // 3. Get Orders list for this day
            const [orders] = await connection.execute(`
                SELECT 
                    o.id,
                    o.ticket_name,
                    o.created_at,
                    o.status,
                    o.gross_amount,
                    o.discount_amount,
                    o.refund_amount,
                    o.net_amount,
                    u.name as cashier_name,
                    b.name as branch_name,
                    (SELECT GROUP_CONCAT(DISTINCT payment_method SEPARATOR ', ') FROM payments WHERE order_id = o.id) as payment_method
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                LEFT JOIN branches b ON o.branch_id = b.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `, params);

            // 4. Get Items sold on this day
            const [items] = await connection.execute(`
                SELECT 
                    COALESCE(oi.product_name, p.name) as item_name,
                    c.name as category_name,
                    IFNULL(SUM(oi.quantity), 0) as quantity,
                    oi.price_at_time as price,
                    IFNULL(SUM(oi.quantity * oi.price_at_time), 0) as total_amount
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                LEFT JOIN products p ON oi.product_id = p.id
                LEFT JOIN categories c ON p.category_id = c.id
                ${whereClause}
                GROUP BY COALESCE(oi.product_name, p.name), c.name, oi.price_at_time
                ORDER BY total_amount DESC
            `, params);

            res.json({
                success: true,
                date,
                summary: daySummary,
                orders,
                items
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching daily sales detail:", error);
        res.status(500).json({ error: "Failed to fetch daily sales detail." });
    }
});

// GET /api/reports/sales-by-item
router.get('/sales-by-item', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            // 1. Table Data (Sales aggregated by Item)
            const tableQuery = `
                SELECT 
                    COALESCE(oi.product_id, p.id) as product_id,
                    COALESCE(oi.product_name, p.name) as item_name,
                    c.name as category_name,
                    IFNULL(SUM(oi.quantity), 0) as items_sold,
                    IFNULL(SUM(oi.quantity * oi.price_at_time), 0) as gross_sales,
                    0 as refunds,
                    IFNULL(SUM(
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as discounts,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as net_sales,
                    IFNULL(SUM(oi.quantity * oi.cost_at_time), 0) as cogs,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        (CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END) - 
                        (oi.quantity * oi.cost_at_time)
                    ), 0) as gross_profit
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                LEFT JOIN products p ON oi.product_id = p.id
                LEFT JOIN categories c ON p.category_id = c.id
                ${whereClause}
                GROUP BY COALESCE(oi.product_id, p.id), COALESCE(oi.product_name, p.name), c.name
                ORDER BY net_sales DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            // Calculate Margin for tableData
            const formattedTableData = tableData.map(row => {
                const margin = row.net_sales > 0 ? (row.gross_profit / row.net_sales) * 100 : 0;
                return {
                    ...row,
                    items_sold: Number(row.items_sold),
                    gross_sales: Number(row.gross_sales),
                    discounts: Number(row.discounts),
                    refunds: Number(row.refunds),
                    net_sales: Number(row.net_sales),
                    cogs: Number(row.cogs),
                    gross_profit: Number(row.gross_profit),
                    margin: margin
                };
            });

            // 2. Top 5 Items
            const top5Items = formattedTableData.slice(0, 5);

            // 3. Chart Data (Total Net Sales Grouped by Date)
            // Reusing logic from sales-summary
            const chartQuery = `
                SELECT 
                    DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d') as date,
                    IFNULL(SUM(o.net_amount - IFNULL(o.refund_amount, 0)), 0) as net_sales
                FROM orders o
                ${whereClause}
                GROUP BY DATE_FORMAT(CONVERT_TZ(o.created_at, '+00:00', '+08:00'), '%Y-%m-%d')
                ORDER BY date ASC
            `;
            const [chartData] = await connection.execute(chartQuery, params);

            res.json({
                success: true,
                tableData: formattedTableData,
                top5Items: top5Items,
                chartData: chartData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by item:", error);
        res.status(500).json({ error: "Failed to fetch sales by item." });
    }
});

// GET /api/reports/sales-by-item/detail
router.get('/sales-by-item/detail', async (req, res) => {
    try {
        const { startDate, endDate, employeeId, itemName, productId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }
            if (productId) {
                whereClause += " AND oi.product_id = ?";
                params.push(productId);
            } else if (itemName) {
                whereClause += " AND (oi.product_name = ? OR p.name = ?)";
                params.push(itemName, itemName);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const query = `
                SELECT 
                    o.id as order_id,
                    o.id as order_number,
                    o.ticket_name,
                    o.created_at,
                    oi.quantity,
                    oi.price_at_time as price,
                    (oi.quantity * oi.price_at_time) as gross_amount,
                    CASE 
                        WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                        ELSE 0 
                    END as discount_amount,
                    (oi.quantity * oi.price_at_time) - (
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ) as total_amount,
                    u.name as cashier_name,
                    b.name as branch_name
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                LEFT JOIN products p ON oi.product_id = p.id
                LEFT JOIN users u ON o.user_id = u.id
                LEFT JOIN branches b ON o.branch_id = b.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `;
            const [transactions] = await connection.execute(query, params);

            res.json({
                success: true,
                transactions
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by item detail:", error);
        res.status(500).json({ error: "Failed to fetch item detail." });
    }
});
router.get('/sales-by-category', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const tableQuery = `
                SELECT 
                    IFNULL(c.name, 'Uncategorized') as category_name,
                    IFNULL(SUM(oi.quantity), 0) as items_sold,
                    IFNULL(SUM(oi.quantity * oi.price_at_time), 0) as gross_sales,
                    IFNULL(SUM(
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as discounts,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as net_sales,
                    IFNULL(SUM(oi.quantity * oi.cost_at_time), 0) as cogs,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        (CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END) - 
                        (oi.quantity * oi.cost_at_time)
                    ), 0) as gross_profit
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                JOIN products p ON oi.product_id = p.id
                LEFT JOIN categories c ON p.category_id = c.id
                ${whereClause}
                GROUP BY c.id, c.name
                ORDER BY net_sales DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            const formattedTableData = tableData.map(row => ({
                ...row,
                items_sold: Number(row.items_sold),
                gross_sales: Number(row.gross_sales),
                discounts: Number(row.discounts),
                net_sales: Number(row.net_sales),
                cogs: Number(row.cogs),
                gross_profit: Number(row.gross_profit)
            }));

            res.json({
                success: true,
                tableData: formattedTableData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by category:", error);
        res.status(500).json({ error: "Failed to fetch sales by category." });
    }
});

// GET /api/reports/sales-by-category/detail
router.get('/sales-by-category/detail', async (req, res) => {
    try {
        const { startDate, endDate, employeeId, categoryName } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }
            if (categoryName && categoryName !== 'Uncategorized') {
                whereClause += " AND c.name = ?";
                params.push(categoryName);
            } else if (categoryName === 'Uncategorized') {
                whereClause += " AND c.name IS NULL";
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const itemsQuery = `
                SELECT 
                    COALESCE(oi.product_name, p.name) as item_name,
                    IFNULL(SUM(oi.quantity), 0) as quantity,
                    oi.price_at_time as price,
                    IFNULL(SUM(oi.quantity * oi.price_at_time), 0) as gross_amount,
                    IFNULL(SUM(
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as discount_amount,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END
                    ), 0) as total_amount,
                    IFNULL(SUM(oi.quantity * oi.cost_at_time), 0) as cogs,
                    IFNULL(SUM(
                        (oi.quantity * oi.price_at_time) - 
                        (CASE 
                            WHEN o.gross_amount > 0 THEN (oi.quantity * oi.price_at_time / o.gross_amount) * o.discount_amount 
                            ELSE 0 
                        END) - 
                        (oi.quantity * oi.cost_at_time)
                    ), 0) as gross_profit
                FROM order_items oi
                JOIN orders o ON oi.order_id = o.id
                JOIN products p ON oi.product_id = p.id
                LEFT JOIN categories c ON p.category_id = c.id
                ${whereClause}
                GROUP BY COALESCE(oi.product_name, p.name), oi.price_at_time
                ORDER BY total_amount DESC
            `;
            const [items] = await connection.execute(itemsQuery, params);

            res.json({
                success: true,
                items
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by category detail:", error);
        res.status(500).json({ error: "Failed to fetch category detail." });
    }
});

// GET /api/reports/sales-by-employee
router.get('/sales-by-employee', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const tableQuery = `
                SELECT 
                    o.user_id,
                    IFNULL(u.name, 'Unknown Employee') as employee_name,
                    IFNULL(SUM(o.gross_amount), 0) as gross_sales,
                    IFNULL(SUM(o.refund_amount), 0) as refunds,
                    IFNULL(SUM(o.discount_amount), 0) as discounts,
                    IFNULL(SUM(o.net_amount - IFNULL(o.refund_amount, 0)), 0) as net_sales,
                    COUNT(o.id) as receipts,
                    IFNULL(SUM(o.net_amount) / NULLIF(COUNT(o.id), 0), 0) as average_sale
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                ${whereClause}
                GROUP BY o.user_id, u.name
                ORDER BY net_sales DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            // Add the "Customers signed up" column which will default to 0
            const formattedData = tableData.map(row => ({
                ...row,
                customers_signed_up: 0
            }));

            res.json({
                success: true,
                tableData: formattedData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by employee:", error);
        res.status(500).json({ error: "Failed to fetch sales by employee." });
    }
});

// GET /api/reports/sales-by-employee/detail
router.get('/sales-by-employee/detail', async (req, res) => {
    try {
        const { startDate, endDate, employeeId, employeeName } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            } else if (employeeName) {
                whereClause += " AND u.name = ?";
                params.push(employeeName);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const ordersQuery = `
                SELECT 
                    o.id,
                    o.ticket_name,
                    o.created_at,
                    o.status,
                    o.gross_amount,
                    o.discount_amount,
                    o.net_amount,
                    (SELECT GROUP_CONCAT(DISTINCT payment_method SEPARATOR ', ') FROM payments WHERE order_id = o.id) as payment_method
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `;
            const [orders] = await connection.execute(ordersQuery, params);

            res.json({
                success: true,
                orders
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching employee detail:", error);
        res.status(500).json({ error: "Failed to fetch employee detail." });
    }
});

// GET /api/reports/sales-by-payment-type
router.get('/sales-by-payment-type', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const tableQuery = `
                SELECT 
                    ${paymentMethodSql('p')} as payment_type,
                    COUNT(DISTINCT o.id) as payment_transactions,
                    IFNULL(SUM(p.amount_paid), 0) as payment_amount,
                    SUM(CASE WHEN o.refund_amount > 0 THEN 1 ELSE 0 END) as refund_transactions,
                    IFNULL(SUM(o.refund_amount), 0) as refund_amount,
                    IFNULL(SUM(p.amount_paid), 0) - IFNULL(SUM(o.refund_amount), 0) as net_amount
                FROM payments p
                JOIN orders o ON p.order_id = o.id
                ${whereClause}
                GROUP BY ${paymentMethodSql('p')}
                ORDER BY net_amount DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            res.json({
                success: true,
                tableData: tableData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by payment type:", error);
        res.status(500).json({ error: "Failed to fetch sales by payment type." });
    }
});

// GET /api/reports/sales-by-payment-type/detail
router.get('/sales-by-payment-type/detail', async (req, res) => {
    try {
        const { startDate, endDate, employeeId, paymentType } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = finalizedOrdersWhere('o');
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }
            if (paymentType) {
                whereClause += ` AND LOWER(${paymentMethodSql('p')}) = LOWER(?)`;
                params.push(paymentType);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const query = `
                SELECT 
                    o.id as order_id,
                    o.ticket_name,
                    ${paymentMethodSql('p')} as payment_method,
                    p.amount_paid,
                    o.created_at,
                    u.name as cashier_name
                FROM payments p
                JOIN orders o ON p.order_id = o.id
                LEFT JOIN users u ON o.user_id = u.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `;
            const [transactions] = await connection.execute(query, params);

            res.json({
                success: true,
                transactions
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by payment type detail:", error);
        res.status(500).json({ error: "Failed to fetch payment type detail." });
    }
});

// GET /api/reports/receipts
router.get('/receipts', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = "WHERE o.status IN ('paid', 'refunded')";
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const tableQuery = `
                SELECT 
                    o.id as receipt_no,
                    o.created_at as date,
                    COALESCE(NULLIF(u.name, ''), NULLIF(u.username, ''), 'Unknown') as employee_name,
                    IFNULL(c.name, '') as customer_name,
                    CASE WHEN o.refund_amount > 0 THEN 'Refund' ELSE 'Sale' END as type,
                    o.total_amount as total
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                LEFT JOIN customers c ON o.customer_id = c.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            const allReceipts = tableData.length;
            const salesCount = tableData.filter(r => r.type === 'Sale').length;
            const refundsCount = tableData.filter(r => r.type === 'Refund').length;

            res.json({
                success: true,
                summary: {
                    allReceipts,
                    salesCount,
                    refundsCount
                },
                tableData: tableData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching receipts:", error);
        res.status(500).json({ error: "Failed to fetch receipts." });
    }
});

// GET /api/reports/sales-by-modifier
router.get('/sales-by-modifier', async (req, res) => {
    try {
        // Since modifiers on order items are not currently tracked in the database,
        // we just return an empty array to render the exact empty state requested.
        res.json({
            success: true,
            tableData: []
        });
    } catch (error) {
        console.error("Error fetching sales by modifier:", error);
        res.status(500).json({ error: "Failed to fetch sales by modifier." });
    }
});

// GET /api/reports/sales-by-modifier/detail
router.get('/sales-by-modifier/detail', async (req, res) => {
    try {
        res.json({
            success: true,
            transactions: []
        });
    } catch (error) {
        console.error("Error fetching sales by modifier detail:", error);
        res.status(500).json({ error: "Failed to fetch modifier detail." });
    }
});

// GET /api/reports/sales-by-discount
router.get('/sales-by-discount', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = `${finalizedOrdersWhere('o')} AND o.discount_amount > 0`;
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const tableQuery = `
                SELECT 
                    ${discountNameSql('o', 'd')} as name,
                    COUNT(o.id) as discounts_applied,
                    SUM(o.discount_amount) as amount_discounted
                FROM orders o
                LEFT JOIN discounts d ON o.discount_id = d.id
                ${whereClause}
                GROUP BY ${discountNameSql('o', 'd')}
                ORDER BY amount_discounted DESC
            `;
            const [tableData] = await connection.execute(tableQuery, params);

            res.json({
                success: true,
                tableData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching sales by discount:", error);
        res.status(500).json({ error: "Failed to fetch sales by discount." });
    }
});

// GET /api/reports/sales-by-discount/detail
router.get('/sales-by-discount/detail', async (req, res) => {
    try {
        const { startDate, endDate, employeeId, discountName } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = `${finalizedOrdersWhere('o')} AND o.discount_amount > 0`;
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }
            if (discountName) {
                whereClause += ` AND ${discountNameSql('o', 'd')} = ?`;
                params.push(discountName);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const query = `
                SELECT 
                    o.id as order_id,
                    o.ticket_name,
                    o.created_at,
                    o.gross_amount,
                    o.discount_amount,
                    o.net_amount,
                    COALESCE(NULLIF(u.name, ''), u.username, 'Unknown') as cashier_name,
                    ${discountNameSql('o', 'd')} as discount_name
                FROM orders o
                LEFT JOIN users u ON o.user_id = u.id
                LEFT JOIN discounts d ON o.discount_id = d.id
                ${whereClause}
                ORDER BY o.created_at DESC
            `;
            const [orders] = await connection.execute(query, params);

            res.json({
                success: true,
                orders
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching discount detail:", error);
        res.status(500).json({ error: "Failed to fetch discount detail." });
    }
});

// GET /api/reports/taxes
router.get('/taxes', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();

        try {
            let whereClause = "WHERE 1=1";
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('o.created_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND o.user_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params));

            const [orders] = await connection.execute(
                `SELECT o.id, o.branch_id, o.dining_option_id, IFNULL(o.net_amount, 0) as net_amount
                 FROM orders o
                 ${whereClause} AND o.status IN ('paid', 'refunded')`,
                params
            );
            const totalNetSales = orders.reduce((s, o) => s + (parseFloat(o.net_amount) || 0), 0);

            const [taxes] = await connection.execute('SELECT * FROM taxes ORDER BY name');
            const [taxBranches] = await connection.execute('SELECT tax_id, branch_id FROM tax_branches');
            const [taxDining] = await connection.execute('SELECT tax_id, dining_option_id FROM tax_dining_options');

            const { tableData, taxableOrderIds } = calculateTaxReport({
                orders,
                taxes,
                taxBranches,
                taxDining
            });

            const taxableTotal = orders
                .filter(o => taxableOrderIds.has(o.id))
                .reduce((s, o) => s + (parseFloat(o.net_amount) || 0), 0);

            res.json({
                success: true,
                summary: {
                    taxableSales: taxableTotal,
                    nonTaxableSales: totalNetSales - taxableTotal,
                    totalNetSales: totalNetSales
                },
                tableData
            });

        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching taxes report:", error);
        res.status(500).json({ error: "Failed to fetch taxes report." });
    }
});

// GET /api/reports/shifts
router.get('/shifts', async (req, res) => {
    try {
        const { startDate, endDate, employeeId } = req.query;
        let connection = await db.getConnection();
        
        try {
            let whereClause = "WHERE 1=1";
            let params = [];

            if (startDate) {
                whereClause += ` AND ${manilaDateSql('s.opened_at')} >= ?`;
                params.push(startDate);
            }
            if (endDate) {
                whereClause += ` AND ${manilaDateSql('s.opened_at')} <= ?`;
                params.push(endDate);
            }
            if (employeeId && employeeId !== 'all') {
                whereClause += " AND s.cashier_id = ?";
                params.push(employeeId);
            }

            ({ whereClause, params } = applyReportBranch(req, whereClause, params, 's'));

            const shiftsQuery = `
                SELECT 
                    s.id,
                    s.cashier_name as pos,
                    s.cashier_name,
                    COALESCE(b.name, '-') as branch_name,
                    COALESCE(pd.name, '-') as pos_device_name,
                    s.status,
                    DATE_FORMAT(CONVERT_TZ(s.opened_at, '+00:00', '+08:00'), '%Y-%m-%d %H:%i:%s') as opening_time,
                    DATE_FORMAT(CONVERT_TZ(s.closed_at, '+00:00', '+08:00'), '%Y-%m-%d %H:%i:%s') as closing_time,
                    s.starting_cash,
                    s.cash_payments,
                    s.cash_refunds,
                    s.paid_in,
                    s.paid_out,
                    s.expected_cash,
                    s.actual_cash,
                    s.difference,
                    (SELECT COUNT(*) FROM orders o
                        WHERE o.status IN ('paid','refunded')
                          AND o.branch_id <=> s.branch_id
                          AND o.pos_device_id <=> s.pos_device_id
                          AND o.created_at >= s.opened_at
                          AND o.created_at <= COALESCE(s.closed_at, NOW())) as orders_count,
                    (SELECT IFNULL(SUM(o.net_amount), 0) FROM orders o
                        WHERE o.status IN ('paid','refunded')
                          AND o.branch_id <=> s.branch_id
                          AND o.pos_device_id <=> s.pos_device_id
                          AND o.created_at >= s.opened_at
                          AND o.created_at <= COALESCE(s.closed_at, NOW())) as net_sales
                FROM pos_shifts s
                LEFT JOIN branches b ON s.branch_id = b.id
                LEFT JOIN pos_devices pd ON s.pos_device_id = pd.id
                ${whereClause}
                ORDER BY s.opened_at DESC
            `;
            const [shiftsResult] = await connection.execute(shiftsQuery, params);

            res.json({
                success: true,
                tableData: shiftsResult
            });
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Error fetching shifts report:", error);
        res.status(500).json({ error: "Failed to fetch shifts report." });
    }
});

// GET /api/reports/receipts/:id - full receipt detail for admin viewing
router.get('/receipts/:id', async (req, res) => {
    try {
        const [orders] = await db.query(
            `SELECT o.*, 
                    COALESCE(NULLIF(u.name, ''), NULLIF(u.username, ''), 'Unknown') as employee_name,
                    c.name as customer_name,
                    b.name as branch_name,
                    b.address as branch_address,
                    pd.name as pos_device_name,
                    dop.name as dining_option_name
             FROM orders o
             LEFT JOIN users u ON o.user_id = u.id
             LEFT JOIN customers c ON o.customer_id = c.id
             LEFT JOIN branches b ON o.branch_id = b.id
             LEFT JOIN pos_devices pd ON o.pos_device_id = pd.id
             LEFT JOIN dining_options dop ON o.dining_option_id = dop.id
             WHERE o.id = ?`,
            [req.params.id]
        );
        if (orders.length === 0) return res.status(404).json({ error: 'Receipt not found' });

        const [items] = await db.query(
            `SELECT oi.id, COALESCE(oi.product_name, p.name) as name, oi.quantity,
                    oi.price_at_time, oi.cost_at_time, oi.notes, oi.customization
             FROM order_items oi
             LEFT JOIN products p ON oi.product_id = p.id
             WHERE oi.order_id = ?`,
            [req.params.id]
        );
        const [payments] = await db.query(
            'SELECT payment_method, amount_paid FROM payments WHERE order_id = ?',
            [req.params.id]
        );

        res.json({ success: true, receipt: { ...orders[0], items, payments } });
    } catch (error) {
        console.error('Error fetching receipt detail:', error);
        res.status(500).json({ error: 'Failed to fetch receipt detail.' });
    }
});

// GET /api/reports/notifications - live notification feed for the admin header
router.get('/notifications', async (req, res) => {
    try {
        const notifications = [];

        const [lowStock] = await db.query(
            `SELECT p.id, p.name, p.in_stock, p.low_stock, IFNULL(b.name, '') as branch_name
             FROM products p LEFT JOIN branches b ON p.branch_id = b.id
             WHERE p.track_stock = 1 AND p.in_stock <= p.low_stock
             ORDER BY p.in_stock ASC LIMIT 20`
        );
        for (const p of lowStock) {
            notifications.push({
                id: `low-${p.id}-${parseFloat(p.in_stock)}`,
                type: 'low_stock',
                title: `Low stock: ${p.name}`,
                message: `${parseFloat(p.in_stock)} left (threshold ${parseFloat(p.low_stock)})${p.branch_name ? ' - ' + p.branch_name : ''}`,
                link: '/admin/products',
                created_at: new Date().toISOString()
            });
        }

        const [shifts] = await db.query(
            `SELECT s.id, s.cashier_name, s.status, s.opened_at, s.closed_at, s.difference,
                    IFNULL(b.name, '') as branch_name, IFNULL(pd.name, '') as device_name
             FROM pos_shifts s
             LEFT JOIN branches b ON s.branch_id = b.id
             LEFT JOIN pos_devices pd ON s.pos_device_id = pd.id
             WHERE s.opened_at >= DATE_SUB(NOW(), INTERVAL 2 DAY)
                OR s.closed_at >= DATE_SUB(NOW(), INTERVAL 2 DAY)
             ORDER BY COALESCE(s.closed_at, s.opened_at) DESC LIMIT 20`
        );
        for (const s of shifts) {
            const where = [s.branch_name, s.device_name].filter(Boolean).join(' - ');
            if (s.status === 'closed') {
                const diff = parseFloat(s.difference || 0);
                notifications.push({
                    id: `shift-closed-${s.id}`,
                    type: 'shift_closed',
                    title: `Shift ended: ${s.cashier_name}`,
                    message: `${where} - variance ${diff.toFixed(2)}`,
                    link: '/admin/reports/shifts',
                    created_at: s.closed_at
                });
            } else {
                notifications.push({
                    id: `shift-open-${s.id}`,
                    type: 'shift_open',
                    title: `Shift started: ${s.cashier_name}`,
                    message: where || 'Shift is open',
                    link: '/admin/reports/shifts',
                    created_at: s.opened_at
                });
            }
        }

        const [[today]] = await db.query(
            `SELECT COUNT(*) as orders, IFNULL(SUM(net_amount), 0) as net
             FROM orders WHERE DATE(created_at) = CURDATE() AND status IN ('paid','refunded')`
        );
        if (today.orders > 0) {
            const day = new Date().toISOString().split('T')[0];
            notifications.push({
                id: `sales-${day}-${today.orders}`,
                type: 'sales',
                title: "Today's sales",
                message: `${today.orders} orders - net ${parseFloat(today.net).toFixed(2)}`,
                link: '/admin/reports/sales-summary',
                created_at: new Date().toISOString()
            });
        }

        notifications.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        res.json({ success: true, notifications });
    } catch (error) {
        console.error('Error fetching notifications:', error);
        res.status(500).json({ error: 'Failed to fetch notifications.' });
    }
});

module.exports = router;
