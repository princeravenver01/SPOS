/**
 * Idempotent migration: Add orders.kds_status and void_audit_logs table.
 * Usage: node backend/migrations/add_kds_and_void_audit.js
 */
const db = require('../db');

async function up() {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'kds_status'`
  );
  if (cols.length === 0) {
    await db.query(`ALTER TABLE orders ADD COLUMN kds_status VARCHAR(20) NOT NULL DEFAULT 'pending' AFTER status`);
    console.log('[MIGRATION] Added orders.kds_status');
  }

  await db.query(`
    CREATE TABLE IF NOT EXISTS void_audit_logs (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT NOT NULL,
      order_item_id INT NULL,
      action_type VARCHAR(32) NOT NULL,
      reason VARCHAR(255) NOT NULL,
      authorized_by_user_id INT NULL,
      authorized_by_name VARCHAR(100) NULL,
      amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_void_audit_order (order_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  console.log('[MIGRATION] Ensured void_audit_logs table');
}

if (require.main === module) {
  up()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[MIGRATION] Failed:', err);
      process.exit(1);
    });
}

module.exports = { up };
