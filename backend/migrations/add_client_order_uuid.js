/**
 * Idempotent migration: Add client_order_uuid to orders table for offline sync idempotency.
 * Usage: node backend/migrations/add_client_order_uuid.js
 */
const db = require('../db');

async function up() {
  const [cols] = await db.query(
    `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders' AND COLUMN_NAME = 'client_order_uuid'`
  );
  if (cols.length === 0) {
    await db.query(`ALTER TABLE orders ADD COLUMN client_order_uuid VARCHAR(100) NULL AFTER pos_device_id`);
    console.log('[MIGRATION] Added orders.client_order_uuid');
  } else {
    console.log('[MIGRATION] orders.client_order_uuid already exists');
  }

  const [duplicateRows] = await db.query(
    `SELECT client_order_uuid, COUNT(*) AS duplicate_count
       FROM orders
      WHERE client_order_uuid IS NOT NULL
      GROUP BY client_order_uuid
     HAVING COUNT(*) > 1
      LIMIT 1`
  );
  if (duplicateRows.length > 0) {
    throw new Error('Cannot enforce unique client_order_uuid: duplicate values already exist. Resolve them before rerunning this migration.');
  }

  const [uniqueIndexes] = await db.query(
    `SHOW INDEX FROM orders WHERE Key_name = 'uq_orders_client_uuid'`
  );
  if (uniqueIndexes.length === 0) {
    await db.query(`ALTER TABLE orders ADD UNIQUE INDEX uq_orders_client_uuid (client_order_uuid)`);
    console.log('[MIGRATION] Added uq_orders_client_uuid');
  } else {
    console.log('[MIGRATION] uq_orders_client_uuid already exists');
  }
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
