function isClientOrderUuidConflict(error) {
  if (error?.code !== 'ER_DUP_ENTRY') return false;
  return /uq_orders_client_uuid|client_order_uuid/i.test(String(error?.message || ''));
}

async function findOrderByClientUuid(connection, clientOrderUuid) {
  if (!clientOrderUuid) return null;
  const [[order]] = await connection.query(
    'SELECT id, status FROM orders WHERE client_order_uuid = ? LIMIT 1',
    [clientOrderUuid]
  );
  return order || null;
}

module.exports = { findOrderByClientUuid, isClientOrderUuidConflict };
