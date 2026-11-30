const { restoreTrackedStock } = require('../services/inventoryService');
const { normalizeOrderMoney, recalculatePercentageDiscount } = require('./orderMoney');

class VoidItemError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function voidOrderItemTransaction(connection, { orderId, itemId, reason, manager }) {
  await connection.beginTransaction();
  try {
    const [[lockedOrder]] = await connection.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (!lockedOrder || lockedOrder.status !== 'open') {
      throw new VoidItemError(400, 'Only open tickets can have items voided.');
    }

    const [[targetItem]] = await connection.query('SELECT * FROM order_items WHERE id = ? AND order_id = ?', [itemId, orderId]);
    if (!targetItem) {
      throw new VoidItemError(404, 'Order item not found on this ticket.');
    }

    const serverVoidAmount = Number(targetItem.price || 0) * Number(targetItem.quantity || 1);

    await connection.execute('DELETE FROM order_items WHERE id = ? AND order_id = ?', [itemId, orderId]);
    await restoreTrackedStock(
      connection,
      {
        product_id: targetItem.product_id,
        variant_id: targetItem.variant_id || null,
        quantity: targetItem.quantity
      },
      {
        branchId: lockedOrder.branch_id || null,
        employeeName: manager.name || manager.username,
        reason: `Void item from ticket #${orderId}`
      }
    );

    const [remainingItems] = await connection.query('SELECT * FROM order_items WHERE order_id = ?', [orderId]);
    const rawGross = remainingItems.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 1), 0);
    let nextDiscount = Number(lockedOrder.discount_amount || 0);
    if (lockedOrder.discount_id) {
      const [dRows] = await connection.query('SELECT type, value FROM discounts WHERE id = ?', [lockedOrder.discount_id]);
      if (dRows[0]?.type === 'percentage') {
        const recalc = recalculatePercentageDiscount(rawGross, dRows[0]);
        if (recalc !== null) nextDiscount = recalc;
      }
    }

    const nextMoney = normalizeOrderMoney({
      items: remainingItems.map((it) => ({ price: it.price, quantity: it.quantity })),
      totalAmount: Math.max(0, rawGross - nextDiscount),
      discountAmount: nextDiscount
    });

    await connection.execute(
      'UPDATE orders SET total_amount = ?, gross_amount = ?, net_amount = ?, discount_amount = ? WHERE id = ?',
      [nextMoney.totalAmount, nextMoney.grossAmount, nextMoney.netAmount, nextMoney.discountAmount, orderId]
    );

    await connection.execute(
      'INSERT INTO void_audit_logs (order_id, order_item_id, action_type, reason, authorized_by_user_id, authorized_by_name, amount) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [orderId, itemId, 'void_item', reason, manager.id, manager.name || manager.username, serverVoidAmount]
    );

    await connection.commit();
    return {
      order: {
        ...lockedOrder,
        total_amount: nextMoney.totalAmount,
        gross_amount: nextMoney.grossAmount,
        net_amount: nextMoney.netAmount,
        discount_amount: nextMoney.discountAmount
      },
      items: remainingItems
    };
  } catch (err) {
    await connection.rollback();
    throw err;
  }
}

function createVoidItemHandler({ db, voidOrderItemFn = voidOrderItemTransaction, validateVoidAuditInput, PinRateLimiter, bcrypt, orderEvents }) {
  const voidPinLimiter = global.__sposVoidPinLimiter || (global.__sposVoidPinLimiter = new PinRateLimiter({ maxAttempts: 5, windowMs: 5 * 60 * 1000 }));
  return async (req, res) => {
    const { item_id, reason, manager_pin } = req.body || {};
    const connection = await db.getConnection();
    try {
      const lockKey = `void:${req.user?.id || req.ip || 'anon'}`;
      if (voidPinLimiter.isLocked(lockKey)) {
        return res.status(429).json({ error: 'Too many failed manager PIN attempts. Please try again in 5 minutes.' });
      }
      const audit = validateVoidAuditInput({ reason });
      if (!manager_pin) {
        return res.status(400).json({ error: 'Manager PIN is required to void an item.' });
      }
      const [managers] = await connection.query(
        `SELECT u.id, u.name, u.username, u.pin_hash FROM users u
         LEFT JOIN access_roles ar ON u.role_id = ar.id
         WHERE LOWER(COALESCE(ar.name, '')) IN ('administrator', 'manager', 'admin')`
      );
      let matchedManager = null;
      for (const mgr of managers) {
        if (!mgr.pin_hash) continue;
        const ok = (mgr.pin_hash.startsWith('$2a$') || mgr.pin_hash.startsWith('$2b$'))
          ? await bcrypt.compare(String(manager_pin), mgr.pin_hash)
          : mgr.pin_hash === String(manager_pin);
        if (ok) { matchedManager = mgr; break; }
      }
      if (!matchedManager) {
        voidPinLimiter.recordFailure(lockKey);
        return res.status(403).json({ error: 'Invalid Manager PIN' });
      }
      voidPinLimiter.reset(lockKey);

      const result = await voidOrderItemFn(connection, {
        orderId: req.params.id,
        itemId: item_id,
        reason: audit.reason,
        manager: matchedManager
      });
      if (orderEvents) orderEvents.emit('update');
      return res.json({ success: true, ...result });
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message || 'Failed to void item' });
    } finally {
      connection.release();
    }
  };
}

module.exports = { voidOrderItemTransaction, VoidItemError, createVoidItemHandler };
