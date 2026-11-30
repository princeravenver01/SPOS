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
 * Checks given product IDs or branch products and sends an alert email
 * to all employees who have email_notifications = 1 and assigned to that branch (or Admins).
 * 
 * @param {number|number[]} productIds - Single product ID or array of product IDs to check
 * @param {number} [branchId] - Optional branch ID context
 */
async function checkAndSendLowStockAlert(productIds, branchId = null) {
    if (!productIds) return;
    const ids = (Array.isArray(productIds) ? productIds : [productIds])
        .map(id => parseInt(id))
        .filter(id => !isNaN(id) && id > 0);

    if (ids.length === 0) return;

    try {
        // 1. Fetch products that are tracked and have stock at or below low_stock threshold
        const [lowStockProducts] = await db.query(
            `SELECT p.id, p.name, p.sku, p.in_stock, p.low_stock, p.branch_id, b.name as branch_name
             FROM products p
             LEFT JOIN branches b ON p.branch_id = b.id
             WHERE p.id IN (?)
               AND p.track_stock = 1
               AND CAST(p.in_stock AS DECIMAL(10,2)) <= CAST(p.low_stock AS DECIMAL(10,2))`,
            [ids]
        );

        if (!lowStockProducts || lowStockProducts.length === 0) {
            return;
        }

        // Group low stock products by branch
        const branchGroups = {};
        for (const prod of lowStockProducts) {
            const bId = prod.branch_id || branchId || 0;
            if (!branchGroups[bId]) {
                branchGroups[bId] = {
                    branchName: prod.branch_name || 'General Inventory',
                    products: []
                };
            }
            branchGroups[bId].products.push(prod);
        }

        // For each branch group, find eligible recipients
        for (const [bIdStr, group] of Object.entries(branchGroups)) {
            const bId = parseInt(bIdStr);

            // Fetch employees with email_notifications = 1 who belong to this branch,
            // OR global administrators with email_notifications = 1
            const [recipients] = await db.query(
                `SELECT DISTINCT u.id, u.name, u.email
                 FROM users u
                 LEFT JOIN user_branches ub ON u.id = ub.user_id
                 LEFT JOIN access_roles ar ON u.role_id = ar.id
                 WHERE u.email_notifications = 1
                   AND u.email IS NOT NULL 
                   AND TRIM(u.email) != ''
                   AND (
                        ub.branch_id = ?
                        OR LOWER(COALESCE(ar.name, '')) LIKE '%admin%'
                   )`,
                [bId]
            );

            if (!recipients || recipients.length === 0) {
                console.log(`[LowStockNotifier] Found ${group.products.length} low stock items for branch ${group.branchName}, but no employees with email notifications enabled.`);
                continue;
            }

            const recipientEmails = recipients.map(r => r.email).filter(Boolean);
            if (recipientEmails.length === 0) continue;

            const itemsRowsHtml = group.products.map(p => `
                <tr style="border-bottom: 1px solid #374151;">
                    <td style="padding: 12px 16px; font-weight: 600; color: #ffffff;">${p.name}</td>
                    <td style="padding: 12px 16px; color: #9ca3af;">${p.sku || '-'}</td>
                    <td style="padding: 12px 16px; color: #ef4444; font-weight: bold; font-size: 15px;">${parseFloat(p.in_stock)}</td>
                    <td style="padding: 12px 16px; color: #fbbf24; font-weight: 600;">${parseFloat(p.low_stock)}</td>
                </tr>
            `).join('');

            const emailHtml = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="utf-8">
                <title>Low Stock Alert</title>
            </head>
            <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f172a; margin: 0; padding: 24px; color: #e2e8f0;">
                <div style="max-width: 600px; margin: 0 auto; background-color: #1e293b; border-radius: 16px; overflow: hidden; border: 1px solid #334155; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.5);">
                    <div style="background: linear-gradient(135deg, #b45309 0%, #d97706 100%); padding: 24px; text-align: left;">
                        <h1 style="margin: 0; color: #ffffff; font-size: 20px; font-weight: 800; letter-spacing: -0.5px;">
                            ⚠️ Low Stock Alert
                        </h1>
                        <p style="margin: 6px 0 0; color: #fef3c7; font-size: 13px;">
                            Branch: <strong>${group.branchName}</strong>
                        </p>
                    </div>

                    <div style="padding: 24px;">
                        <p style="margin-top: 0; font-size: 14px; color: #cbd5e1; line-height: 1.5;">
                            The following product(s) have reached or fallen below their configured <strong>Low Stock Threshold</strong>. Please reorder or restock immediately.
                        </p>

                        <table style="width: 100%; border-collapse: collapse; margin-top: 16px; font-size: 13px; text-align: left; background-color: #0f172a; border-radius: 8px; overflow: hidden;">
                            <thead>
                                <tr style="background-color: #1e293b; border-bottom: 2px solid #334155; color: #94a3b8; text-transform: uppercase; font-size: 11px; letter-spacing: 0.5px;">
                                    <th style="padding: 10px 16px;">Product</th>
                                    <th style="padding: 10px 16px;">SKU</th>
                                    <th style="padding: 10px 16px;">Current Stock</th>
                                    <th style="padding: 10px 16px;">Threshold</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${itemsRowsHtml}
                            </tbody>
                        </table>

                        <div style="margin-top: 24px; padding: 14px; background-color: #0f172a; border-left: 4px solid #f59e0b; border-radius: 6px; font-size: 12px; color: #94a3b8;">
                            You received this email because <strong>Email Notifications</strong> is enabled for your account under <em>Admin → People & Profiles → Employees</em>.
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
                        subject: `[Low Stock Alert] ${group.products.length} item(s) below threshold - ${group.branchName}`,
                        html: emailHtml
                    });
                    console.log(`[LowStockNotifier] Sent alert to ${recipient.email} (${recipient.name}) for branch ${group.branchName}`);
                } catch (mailErr) {
                    console.error(`[LowStockNotifier] Failed to send email to ${recipient.email}:`, mailErr.message);
                }
            }
        }
    } catch (err) {
        console.error('[LowStockNotifier] Error checking low stock alerts:', err);
    }
}

module.exports = {
    checkAndSendLowStockAlert
};
