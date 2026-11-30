const nodemailer = require('nodemailer');
const db = require('../db');

const transporter = nodemailer.createTransport({
    host: 'smtp.hostinger.com',
    port: 465,
    secure: true,
    auth: {
        user: 'noreply@silingan.online',
        pass: 'SilinganCucina2026!'
    },
    tls: {
        rejectUnauthorized: false
    }
});

/**
 * Retrieve all employees who have email_notifications enabled and have a valid email.
 */
async function getNotificationRecipients() {
    try {
        const [rows] = await db.query(
            `SELECT id, name, email, username 
             FROM users 
             WHERE email_notifications = 1 
               AND email IS NOT NULL 
               AND TRIM(email) != ''`
        );
        return rows || [];
    } catch (err) {
        console.error('[NotificationService] Failed to fetch notification recipients:', err);
        return [];
    }
}

/**
 * Format currency helper
 */
function formatCurrency(amount) {
    const num = parseFloat(amount || 0);
    return '₱' + num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Format datetime helper in Philippine standard
 */
function formatDateTime(dateStr) {
    if (!dateStr) return 'N/A';
    try {
        const d = new Date(dateStr);
        return d.toLocaleString('en-PH', {
            dateStyle: 'medium',
            timeStyle: 'short',
            timeZone: 'Asia/Manila'
        });
    } catch {
        return String(dateStr);
    }
}

/**
 * Send Shift Notification (Started or Closed) to all enabled employees.
 *
 * @param {Object} params
 * @param {'started'|'ended'} params.type
 * @param {Object} params.shift
 */
async function sendShiftNotification({ type, shift }) {
    try {
        const recipients = await getNotificationRecipients();
        if (recipients.length === 0) {
            console.log(`[ShiftNotifier] No employees with email notifications enabled for shift ${type}`);
            return;
        }

        // Fetch enriched details for this shift
        const [[shiftDetails]] = await db.query(
            `SELECT s.*, 
                    COALESCE(b.name, 'All Branches') as branch_name,
                    COALESCE(b.address, '') as branch_address,
                    COALESCE(pd.name, 'Default POS Register') as pos_device_name
             FROM pos_shifts s
             LEFT JOIN branches b ON s.branch_id = b.id
             LEFT JOIN pos_devices pd ON s.pos_device_id = pd.id
             WHERE s.id = ?`,
            [shift.id]
        );

        const s = shiftDetails || shift;
        const isStarted = (type === 'started');
        const actionTitle = isStarted ? 'Shift Started' : 'Shift Ended (Closed)';
        const themeColor = isStarted ? '#10b981' : '#f59e0b'; // Emerald for start, Amber for close

        const detailsRows = isStarted ? `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Cashier / Employee:</td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 700;">${s.cashier_name || 'N/A'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Branch:</td>
                <td style="padding: 10px 14px; color: #38bdf8; font-weight: 600;">${s.branch_name || 'Default Branch'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">POS Device / Terminal:</td>
                <td style="padding: 10px 14px; color: #facc15; font-weight: 600;">${s.pos_device_name || 'Default Register'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Shift Opened At:</td>
                <td style="padding: 10px 14px; color: #ffffff;">${formatDateTime(s.opened_at)}</td>
            </tr>
            <tr>
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Starting Drawer Cash:</td>
                <td style="padding: 10px 14px; color: #34d399; font-weight: 800; font-size: 16px;">${formatCurrency(s.starting_cash)}</td>
            </tr>
        ` : `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Cashier / Employee:</td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 700;">${s.cashier_name || 'N/A'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Branch:</td>
                <td style="padding: 10px 14px; color: #38bdf8; font-weight: 600;">${s.branch_name || 'Default Branch'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">POS Device / Terminal:</td>
                <td style="padding: 10px 14px; color: #facc15; font-weight: 600;">${s.pos_device_name || 'Default Register'}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Shift Duration:</td>
                <td style="padding: 10px 14px; color: #cbd5e1;">${formatDateTime(s.opened_at)} &rarr; ${formatDateTime(s.closed_at || new Date())}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Starting Drawer Cash:</td>
                <td style="padding: 10px 14px; color: #cbd5e1;">${formatCurrency(s.starting_cash)}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Total Cash Payments:</td>
                <td style="padding: 10px 14px; color: #34d399; font-weight: 600;">${formatCurrency(s.cash_payments)}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Cash Refunds:</td>
                <td style="padding: 10px 14px; color: #f87171;">-${formatCurrency(s.cash_refunds)}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Paid In / Paid Out:</td>
                <td style="padding: 10px 14px; color: #cbd5e1;">+${formatCurrency(s.paid_in)} / -${formatCurrency(s.paid_out)}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Expected Drawer Cash:</td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 700;">${formatCurrency(s.expected_cash)}</td>
            </tr>
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Actual Counted Cash:</td>
                <td style="padding: 10px 14px; color: #38bdf8; font-weight: 800; font-size: 15px;">${formatCurrency(s.actual_cash)}</td>
            </tr>
            <tr>
                <td style="padding: 10px 14px; color: #94a3b8; font-weight: 500;">Cash Difference / Variance:</td>
                <td style="padding: 10px 14px; color: ${parseFloat(s.difference) < 0 ? '#ef4444' : (parseFloat(s.difference) > 0 ? '#10b981' : '#94a3b8')}; font-weight: 800; font-size: 15px;">
                    ${parseFloat(s.difference) > 0 ? '+' : ''}${formatCurrency(s.difference)}
                </td>
            </tr>
        `;

        const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>${actionTitle}</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; margin: 0; padding: 24px; color: #e2e8f0;">
            <div style="max-width: 600px; margin: 0 auto; background-color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #334155; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);">
                <div style="background-color: ${themeColor}; padding: 24px; text-align: left;">
                    <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">
                        ${isStarted ? '🟢' : '🔴'} ${actionTitle}
                    </h1>
                    <p style="margin: 6px 0 0; color: #ffffff; opacity: 0.9; font-size: 13px;">
                        ${s.branch_name} &bull; ${s.pos_device_name}
                    </p>
                </div>

                <div style="padding: 24px;">
                    <p style="margin-top: 0; font-size: 14px; color: #cbd5e1; line-height: 1.5;">
                        A shift has been <strong>${isStarted ? 'started' : 'ended and closed'}</strong> on POS terminal <strong>${s.pos_device_name}</strong> at <strong>${s.branch_name}</strong>. Here are the shift details:
                    </p>

                    <table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; text-align: left; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <tbody>
                            ${detailsRows}
                        </tbody>
                    </table>

                    <div style="margin-top: 24px; padding: 14px; background-color: #0f172a; border-left: 4px solid #f59e0b; border-radius: 6px; font-size: 12px; color: #94a3b8;">
                        You received this automated notification because <strong>Email Notifications</strong> is enabled on your staff profile under <em>Admin → People & Profiles → Employees</em>.
                    </div>
                </div>

                <div style="padding: 16px 24px; background-color: #0f172a; border-top: 1px solid #334155; text-align: center; font-size: 11px; color: #64748b;">
                    SPOS Localized POS System &copy; ${new Date().getFullYear()} Silingan Cucina
                </div>
            </div>
        </body>
        </html>
        `;

        for (const recipient of recipients) {
            try {
                await transporter.sendMail({
                    from: '"Silingan POS Alerts" <noreply@silingan.online>',
                    to: recipient.email,
                    subject: `[${actionTitle}] ${s.branch_name} - ${s.pos_device_name} (${s.cashier_name})`,
                    html: emailHtml
                });
                console.log(`[ShiftNotifier] Sent ${actionTitle} email to ${recipient.email}`);
            } catch (mailErr) {
                console.error(`[ShiftNotifier] Failed to send email to ${recipient.email}:`, mailErr.message);
            }
        }
    } catch (err) {
        console.error('[ShiftNotifier] Error sending shift notification:', err);
    }
}

/**
 * Generate and send the comprehensive Daily End-of-Day Sales Report (12:00 AM to 11:59 PM)
 * covering all branches, POS devices, sales breakdowns, categories, payment types, and shifts.
 *
 * @param {string} [specificDate] - Optional YYYY-MM-DD date. Defaults to today's date in PH timezone.
 */
async function sendDailySalesReport(specificDate = null) {
    try {
        const recipients = await getNotificationRecipients();
        if (recipients.length === 0) {
            console.log('[DailySalesReport] No employees with email notifications enabled. Skipping.');
            return;
        }

        // Determine target date (YYYY-MM-DD) in Manila / Philippine timezone
        let targetDate = specificDate;
        if (!targetDate) {
            const now = new Date();
            const phString = now.toLocaleString('en-US', { timeZone: 'Asia/Manila' });
            const phDate = new Date(phString);
            const yyyy = phDate.getFullYear();
            const mm = String(phDate.getMonth() + 1).padStart(2, '0');
            const dd = String(phDate.getDate()).padStart(2, '0');
            targetDate = `${yyyy}-${mm}-${dd}`;
        }

        console.log(`[DailySalesReport] Compiling daily sales report for ${targetDate}...`);

        // 1. Overall Totals for the Day
        const [[overallTotals]] = await db.query(
            `SELECT 
                COUNT(*) as total_orders,
                IFNULL(SUM(gross_amount), 0) as gross_sales,
                IFNULL(SUM(discount_amount), 0) as total_discounts,
                IFNULL(SUM(refund_amount), 0) as total_refunds,
                IFNULL(SUM(net_amount), 0) as net_sales
             FROM orders
             WHERE DATE(created_at) = ? AND status IN ('paid', 'refunded')`,
            [targetDate]
        );

        // Total COGS and Gross Profit for the Day
        const [[cogsRow]] = await db.query(
            `SELECT IFNULL(SUM(oi.cost_at_time * oi.quantity), 0) as total_cogs
             FROM order_items oi
             JOIN orders o ON oi.order_id = o.id
             WHERE DATE(o.created_at) = ? AND o.status IN ('paid', 'refunded')`,
            [targetDate]
        );
        const totalCogs = parseFloat(cogsRow?.total_cogs || 0);
        const netSales = parseFloat(overallTotals.net_sales || 0);
        const grossProfit = netSales - totalCogs;
        const profitMargin = netSales > 0 ? ((grossProfit / netSales) * 100).toFixed(1) : '0.0';

        // 2. Sales By Branch
        const [branchSales] = await db.query(
            `SELECT 
                COALESCE(b.name, 'Unassigned Branch') as branch_name,
                COUNT(o.id) as order_count,
                IFNULL(SUM(o.gross_amount), 0) as gross_sales,
                IFNULL(SUM(o.discount_amount), 0) as discounts,
                IFNULL(SUM(o.net_amount), 0) as net_sales
             FROM orders o
             LEFT JOIN branches b ON o.branch_id = b.id
             WHERE DATE(o.created_at) = ? AND o.status IN ('paid', 'refunded')
             GROUP BY o.branch_id, b.name
             ORDER BY net_sales DESC`,
            [targetDate]
        );

        // 3. Sales By POS Device
        const [posDeviceSales] = await db.query(
            `SELECT 
                COALESCE(pd.name, 'Unassigned Device') as device_name,
                COALESCE(b.name, 'Unknown Branch') as branch_name,
                COUNT(o.id) as order_count,
                IFNULL(SUM(o.net_amount), 0) as net_sales
             FROM orders o
             LEFT JOIN pos_devices pd ON o.pos_device_id = pd.id
             LEFT JOIN branches b ON o.branch_id = b.id
             WHERE DATE(o.created_at) = ? AND o.status IN ('paid', 'refunded')
             GROUP BY o.pos_device_id, pd.name, b.name
             ORDER BY net_sales DESC`,
            [targetDate]
        );

        // 4. Sales By Payment Method
        const [paymentBreakdown] = await db.query(
            `SELECT 
                COALESCE(p.payment_method, 'Unknown') as method,
                COUNT(p.id) as transactions_count,
                IFNULL(SUM(p.amount_paid), 0) as total_collected
             FROM payments p
             JOIN orders o ON p.order_id = o.id
             WHERE DATE(o.created_at) = ? AND o.status IN ('paid', 'refunded')
             GROUP BY p.payment_method
             ORDER BY total_collected DESC`,
            [targetDate]
        );

        // 5. Top 5 Best Selling Items of the Day
        const [topItems] = await db.query(
            `SELECT 
                COALESCE(oi.product_name, p.name) as product_name,
                SUM(oi.quantity) as qty_sold,
                SUM(oi.quantity * oi.price_at_time) as revenue
             FROM order_items oi
             JOIN orders o ON oi.order_id = o.id
             LEFT JOIN products p ON oi.product_id = p.id
             WHERE DATE(o.created_at) = ? AND o.status IN ('paid', 'refunded')
             GROUP BY oi.product_id, product_name
             ORDER BY qty_sold DESC
             LIMIT 5`,
            [targetDate]
        );

        // 6. Shifts Conducted Today (Across all branches & devices)
        const [todayShifts] = await db.query(
            `SELECT s.*, 
                    COALESCE(b.name, 'Branch') as branch_name,
                    COALESCE(pd.name, 'POS') as device_name
             FROM pos_shifts s
             LEFT JOIN branches b ON s.branch_id = b.id
             LEFT JOIN pos_devices pd ON s.pos_device_id = pd.id
             WHERE DATE(s.opened_at) = ? OR DATE(s.closed_at) = ?
             ORDER BY s.opened_at ASC`,
            [targetDate, targetDate]
        );

        // BUILD HTML TABLES
        const branchRowsHtml = branchSales.length > 0 ? branchSales.map(b => `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">${b.branch_name}</td>
                <td style="padding: 10px 14px; text-align: center; color: #94a3b8;">${b.order_count}</td>
                <td style="padding: 10px 14px; text-align: right; color: #cbd5e1;">${formatCurrency(b.gross_sales)}</td>
                <td style="padding: 10px 14px; text-align: right; color: #f87171;">-${formatCurrency(b.discounts)}</td>
                <td style="padding: 10px 14px; text-align: right; color: #34d399; font-weight: 700;">${formatCurrency(b.net_sales)}</td>
            </tr>
        `).join('') : `<tr><td colspan="5" style="padding: 12px; text-align: center; color: #94a3b8;">No branch sales recorded today</td></tr>`;

        const deviceRowsHtml = posDeviceSales.length > 0 ? posDeviceSales.map(d => `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">${d.device_name}</td>
                <td style="padding: 10px 14px; color: #38bdf8;">${d.branch_name}</td>
                <td style="padding: 10px 14px; text-align: center; color: #94a3b8;">${d.order_count}</td>
                <td style="padding: 10px 14px; text-align: right; color: #34d399; font-weight: 700;">${formatCurrency(d.net_sales)}</td>
            </tr>
        `).join('') : `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #94a3b8;">No device transactions recorded</td></tr>`;

        const paymentRowsHtml = paymentBreakdown.length > 0 ? paymentBreakdown.map(p => `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600; text-transform: capitalize;">${p.method}</td>
                <td style="padding: 10px 14px; text-align: center; color: #94a3b8;">${p.transactions_count}</td>
                <td style="padding: 10px 14px; text-align: right; color: #38bdf8; font-weight: 700;">${formatCurrency(p.total_collected)}</td>
            </tr>
        `).join('') : `<tr><td colspan="3" style="padding: 12px; text-align: center; color: #94a3b8;">No payments recorded</td></tr>`;

        const topItemsRowsHtml = topItems.length > 0 ? topItems.map((item, idx) => `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #facc15; font-weight: bold;">#${idx + 1}</td>
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">${item.product_name}</td>
                <td style="padding: 10px 14px; text-align: center; color: #cbd5e1; font-weight: 700;">${parseFloat(item.qty_sold)}</td>
                <td style="padding: 10px 14px; text-align: right; color: #34d399; font-weight: 700;">${formatCurrency(item.revenue)}</td>
            </tr>
        `).join('') : `<tr><td colspan="4" style="padding: 12px; text-align: center; color: #94a3b8;">No items sold today</td></tr>`;

        const shiftsRowsHtml = todayShifts.length > 0 ? todayShifts.map(s => `
            <tr style="border-bottom: 1px solid #334155;">
                <td style="padding: 10px 14px; color: #ffffff; font-weight: 600;">${s.cashier_name}</td>
                <td style="padding: 10px 14px; color: #38bdf8;">${s.branch_name} &bull; ${s.device_name}</td>
                <td style="padding: 10px 14px; text-align: center;">
                    <span style="display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; text-transform: uppercase; background-color: ${s.status === 'open' ? '#065f46; color: #34d399' : '#374151; color: #9ca3af'};">
                        ${s.status}
                    </span>
                </td>
                <td style="padding: 10px 14px; text-align: right; color: #cbd5e1;">${formatCurrency(s.starting_cash)}</td>
                <td style="padding: 10px 14px; text-align: right; color: #34d399;">${formatCurrency(s.cash_payments)}</td>
                <td style="padding: 10px 14px; text-align: right; color: ${parseFloat(s.difference) < 0 ? '#ef4444' : '#94a3b8'}; font-weight: 600;">
                    ${s.difference !== null ? formatCurrency(s.difference) : '-'}
                </td>
            </tr>
        `).join('') : `<tr><td colspan="6" style="padding: 12px; text-align: center; color: #94a3b8;">No shifts recorded for this day</td></tr>`;

        const emailHtml = `
        <!DOCTYPE html>
        <html>
        <head>
            <meta charset="utf-8">
            <title>Daily Sales Report - ${targetDate}</title>
        </head>
        <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; margin: 0; padding: 24px; color: #e2e8f0;">
            <div style="max-width: 720px; margin: 0 auto; background-color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #334155; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.6);">
                
                <!-- Header -->
                <div style="background: linear-gradient(135deg, #1e3a8a 0%, #3b82f6 100%); padding: 28px; text-align: left;">
                    <span style="background-color: rgba(255,255,255,0.2); color: #ffffff; padding: 4px 10px; border-radius: 20px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px;">
                        End-of-Day Report (12:00 AM &ndash; 11:59 PM)
                    </span>
                    <h1 style="margin: 10px 0 0; color: #ffffff; font-size: 24px; font-weight: 800; letter-spacing: -0.5px;">
                        📊 Daily Sales &amp; Operations Report
                    </h1>
                    <p style="margin: 6px 0 0; color: #bfdbfe; font-size: 14px;">
                        Date: <strong>${targetDate}</strong> &bull; All Branches &amp; POS Devices
                    </p>
                </div>

                <div style="padding: 24px;">

                    <!-- Metric Cards -->
                    <div style="display: table; width: 100%; margin-bottom: 24px;">
                        <div style="display: table-row;">
                            <div style="display: table-cell; width: 33.33%; padding: 12px; background-color: #0f172a; border-radius: 8px; border: 1px solid #334155; text-align: center;">
                                <div style="font-size: 11px; text-transform: uppercase; color: #94a3b8; font-weight: 600;">Gross Sales</div>
                                <div style="font-size: 18px; color: #ffffff; font-weight: 800; margin-top: 4px;">${formatCurrency(overallTotals.gross_sales)}</div>
                            </div>
                            <div style="display: table-cell; width: 2%;"></div>
                            <div style="display: table-cell; width: 33.33%; padding: 12px; background-color: #0f172a; border-radius: 8px; border: 1px solid #334155; text-align: center;">
                                <div style="font-size: 11px; text-transform: uppercase; color: #34d399; font-weight: 600;">Net Sales</div>
                                <div style="font-size: 18px; color: #34d399; font-weight: 800; margin-top: 4px;">${formatCurrency(netSales)}</div>
                            </div>
                            <div style="display: table-cell; width: 2%;"></div>
                            <div style="display: table-cell; width: 33.33%; padding: 12px; background-color: #0f172a; border-radius: 8px; border: 1px solid #334155; text-align: center;">
                                <div style="font-size: 11px; text-transform: uppercase; color: #facc15; font-weight: 600;">Gross Profit (${profitMargin}%)</div>
                                <div style="font-size: 18px; color: #facc15; font-weight: 800; margin-top: 4px;">${formatCurrency(grossProfit)}</div>
                            </div>
                        </div>
                    </div>

                    <!-- Additional Summary Stats -->
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 13px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <tbody>
                            <tr style="border-bottom: 1px solid #334155;">
                                <td style="padding: 10px 16px; color: #94a3b8;">Total Completed Transactions:</td>
                                <td style="padding: 10px 16px; color: #ffffff; font-weight: bold; text-align: right;">${overallTotals.total_orders} orders</td>
                            </tr>
                            <tr style="border-bottom: 1px solid #334155;">
                                <td style="padding: 10px 16px; color: #94a3b8;">Total Discounts Granted:</td>
                                <td style="padding: 10px 16px; color: #f87171; text-align: right;">-${formatCurrency(overallTotals.total_discounts)}</td>
                            </tr>
                            <tr style="border-bottom: 1px solid #334155;">
                                <td style="padding: 10px 16px; color: #94a3b8;">Total Refunds:</td>
                                <td style="padding: 10px 16px; color: #f87171; text-align: right;">-${formatCurrency(overallTotals.total_refunds)}</td>
                            </tr>
                            <tr>
                                <td style="padding: 10px 16px; color: #94a3b8;">Cost of Goods Sold (COGS):</td>
                                <td style="padding: 10px 16px; color: #cbd5e1; text-align: right;">${formatCurrency(totalCogs)}</td>
                            </tr>
                        </tbody>
                    </table>

                    <!-- Section: Sales By Branch -->
                    <h3 style="margin: 0 0 10px; font-size: 15px; color: #38bdf8; text-transform: uppercase; letter-spacing: 0.5px;">
                        🏢 Sales By Branch
                    </h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 12px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <thead>
                            <tr style="background-color: #1e293b; color: #94a3b8; text-transform: uppercase; font-size: 11px;">
                                <th style="padding: 10px 14px; text-align: left;">Branch</th>
                                <th style="padding: 10px 14px; text-align: center;">Orders</th>
                                <th style="padding: 10px 14px; text-align: right;">Gross</th>
                                <th style="padding: 10px 14px; text-align: right;">Discounts</th>
                                <th style="padding: 10px 14px; text-align: right;">Net Sales</th>
                            </tr>
                        </thead>
                        <tbody>${branchRowsHtml}</tbody>
                    </table>

                    <!-- Section: Sales By POS Device -->
                    <h3 style="margin: 0 0 10px; font-size: 15px; color: #facc15; text-transform: uppercase; letter-spacing: 0.5px;">
                        💻 Sales By POS Device
                    </h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 12px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <thead>
                            <tr style="background-color: #1e293b; color: #94a3b8; text-transform: uppercase; font-size: 11px;">
                                <th style="padding: 10px 14px; text-align: left;">Device Name</th>
                                <th style="padding: 10px 14px; text-align: left;">Branch</th>
                                <th style="padding: 10px 14px; text-align: center;">Orders</th>
                                <th style="padding: 10px 14px; text-align: right;">Net Sales</th>
                            </tr>
                        </thead>
                        <tbody>${deviceRowsHtml}</tbody>
                    </table>

                    <!-- Section: Payment Types -->
                    <h3 style="margin: 0 0 10px; font-size: 15px; color: #34d399; text-transform: uppercase; letter-spacing: 0.5px;">
                        💳 Payment Methods Breakdown
                    </h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 12px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <thead>
                            <tr style="background-color: #1e293b; color: #94a3b8; text-transform: uppercase; font-size: 11px;">
                                <th style="padding: 10px 14px; text-align: left;">Payment Method</th>
                                <th style="padding: 10px 14px; text-align: center;">Transactions</th>
                                <th style="padding: 10px 14px; text-align: right;">Total Collected</th>
                            </tr>
                        </thead>
                        <tbody>${paymentRowsHtml}</tbody>
                    </table>

                    <!-- Section: Top Items -->
                    <h3 style="margin: 0 0 10px; font-size: 15px; color: #a78bfa; text-transform: uppercase; letter-spacing: 0.5px;">
                        ⭐ Top 5 Selling Items
                    </h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 28px; font-size: 12px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <thead>
                            <tr style="background-color: #1e293b; color: #94a3b8; text-transform: uppercase; font-size: 11px;">
                                <th style="padding: 10px 14px; text-align: left; width: 40px;">Rank</th>
                                <th style="padding: 10px 14px; text-align: left;">Item</th>
                                <th style="padding: 10px 14px; text-align: center;">Qty Sold</th>
                                <th style="padding: 10px 14px; text-align: right;">Revenue</th>
                            </tr>
                        </thead>
                        <tbody>${topItemsRowsHtml}</tbody>
                    </table>

                    <!-- Section: Shifts Summary -->
                    <h3 style="margin: 0 0 10px; font-size: 15px; color: #f97316; text-transform: uppercase; letter-spacing: 0.5px;">
                        ⏱️ Shifts Summary
                    </h3>
                    <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 12px; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                        <thead>
                            <tr style="background-color: #1e293b; color: #94a3b8; text-transform: uppercase; font-size: 11px;">
                                <th style="padding: 10px 14px; text-align: left;">Cashier</th>
                                <th style="padding: 10px 14px; text-align: left;">Register</th>
                                <th style="padding: 10px 14px; text-align: center;">Status</th>
                                <th style="padding: 10px 14px; text-align: right;">Starting Cash</th>
                                <th style="padding: 10px 14px; text-align: right;">Cash Sales</th>
                                <th style="padding: 10px 14px; text-align: right;">Variance</th>
                            </tr>
                        </thead>
                        <tbody>${shiftsRowsHtml}</tbody>
                    </table>

                    <div style="margin-top: 24px; padding: 14px; background-color: #0f172a; border-left: 4px solid #3b82f6; border-radius: 6px; font-size: 12px; color: #94a3b8;">
                        This daily report is automatically compiled every night at 11:59 PM covering all activity from 12:00 AM to 11:59 PM across all branches and POS terminals.
                    </div>
                </div>

                <div style="padding: 16px 24px; background-color: #0f172a; border-top: 1px solid #334155; text-align: center; font-size: 11px; color: #64748b;">
                    SPOS Localized POS System &copy; ${new Date().getFullYear()} Silingan Cucina
                </div>
            </div>
        </body>
        </html>
        `;

        for (const recipient of recipients) {
            try {
                await transporter.sendMail({
                    from: '"Silingan POS Daily Reports" <noreply@silingan.online>',
                    to: recipient.email,
                    subject: `[Daily Sales Report] ${targetDate} - All Branches & Devices`,
                    html: emailHtml
                });
                console.log(`[DailySalesReport] Successfully delivered daily sales report to ${recipient.email}`);
            } catch (mailErr) {
                console.error(`[DailySalesReport] Failed to send report to ${recipient.email}:`, mailErr.message);
            }
        }
    } catch (err) {
        console.error('[DailySalesReport] Error generating/sending daily sales report:', err);
    }
}

/**
 * Initializes the daily cron/interval scheduler that fires at 11:59 PM every single day.
 * It checks every minute for 23:59 in the local time zone and triggers sendDailySalesReport.
 */
let lastReportedDay = null;
function initDailyReportScheduler() {
    console.log('[DailyReportScheduler] Initialized daily 11:59 PM report scheduler.');

    setInterval(async () => {
        try {
            const now = new Date();
            // Determine current hour & minute in Philippine timezone
            const phString = now.toLocaleString('en-US', { timeZone: 'Asia/Manila' });
            const phDate = new Date(phString);
            const hours = phDate.getHours();
            const minutes = phDate.getMinutes();
            const yyyy = phDate.getFullYear();
            const mm = String(phDate.getMonth() + 1).padStart(2, '0');
            const dd = String(phDate.getDate()).padStart(2, '0');
            const dateKey = `${yyyy}-${mm}-${dd}`;

            // Check if it is 11:59 PM (23:59) and hasn't already sent for today
            if (hours === 23 && minutes === 59 && lastReportedDay !== dateKey) {
                lastReportedDay = dateKey;
                console.log(`[DailyReportScheduler] 11:59 PM trigger reached for date ${dateKey}. Sending report...`);
                await sendDailySalesReport(dateKey);
            }
        } catch (e) {
            console.error('[DailyReportScheduler] Scheduler tick error:', e);
        }
    }, 45000); // Check every 45 seconds
}

module.exports = {
    sendShiftNotification,
    sendDailySalesReport,
    initDailyReportScheduler
};
