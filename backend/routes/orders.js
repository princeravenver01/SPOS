const express = require('express');
const router = express.Router();
const { findOrderByClientUuid, isClientOrderUuidConflict } = require('../lib/orderIdempotency');
const { enforceKdsOrderAccess } = require('../lib/kdsAccess');

router.use(enforceKdsOrderAccess);
const db = require('../db');
const { checkAndSendLowStockAlert } = require('../services/lowStockNotifier');
const { deductTrackedStock, restoreTrackedStock, InventoryConflictError } = require('../services/inventoryService');
const { lockOrderForUpdate, shouldRestockOrder } = require('../lib/orderLock');
const { OrderValidationError, normalizeOrderMoney, validatePayments, recalculatePercentageDiscount } = require('../lib/orderMoney');
const { allocateAmountByWeights, allocateSplitTotals, copyableTicketFields, ticketGrossAmount, isStaleTicketUpdate } = require('../lib/ticketTotals');

const { EventEmitter } = require('events');
const orderEvents = new EventEmitter();
orderEvents.setMaxListeners(100);

router.get('/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const onUpdate = () => {
    res.write('data: update\n\n');
  };

  orderEvents.on('update', onUpdate);

  req.on('close', () => {
    orderEvents.removeListener('update', onUpdate);
  });
});


// --- Ticket customization (variants / modifiers) helpers ---
function packCustomization(item) {
  const mods = Array.isArray(item.selected_modifiers) ? item.selected_modifiers.map(m => ({ id: m.id, name: m.name, price: m.price })) : [];
  if (!item.variant_name && mods.length === 0) return null;
  return JSON.stringify({
    variant_name: item.variant_name || null,
    selected_modifiers: mods,
    base_price: item.base_price !== undefined ? item.base_price : null
  });
}

function unpackItem(row) {
  const out = {
    id: row.product_id,
    name: row.product_name || row.name,
    quantity: row.quantity,
    price: parseFloat(row.price_at_time),
    cost: parseFloat(row.cost_at_time || 0),
    variant_id: row.variant_id || null,
    comment: row.notes || undefined
  };
  if (row.customization) {
    try {
      const c = JSON.parse(row.customization);
      out.variant_name = c.variant_name || null;
      out.selected_modifiers = c.selected_modifiers || [];
      if (c.base_price !== null && c.base_price !== undefined) out.base_price = parseFloat(c.base_price);
    } catch (e) { /* ignore malformed */ }
  }
  return out;
}

async function findDuplicateTicket(conn, { branch_id, pos_device_id, name, excludeId }) {
  if (!name || !String(name).trim()) return null;
  const [rows] = await conn.query(
    `SELECT id FROM orders WHERE status = 'open' AND branch_id <=> ? AND pos_device_id <=> ? AND LOWER(TRIM(ticket_name)) = LOWER(TRIM(?)) AND id <> ? LIMIT 1`,
    [branch_id || null, pos_device_id || null, name, excludeId || 0]
  );
  return rows[0] || null;
}

// Real-time duplicate ticket name check
router.get('/check-name', async (req, res) => {
  try {
    const { branch_id, pos_device_id, name, exclude_id } = req.query;
    const dup = await findDuplicateTicket(db, { branch_id, pos_device_id, name, excludeId: exclude_id });
    res.json({ exists: !!dup });
  } catch (error) {
    res.status(500).json({ error: 'Failed to check ticket name.' });
  }
});

router.post('/create', async (req, res) => {
  const { user_id, shift_id, table_id, customer_id, dining_option_id, ticket_name, items, total_amount, payment_method, amount_tendered, payments, status, discount_id, discount_name, discount_amount, branch_id, pax, pos_device_id, client_order_uuid } = req.body;
  const connection = await db.getConnection();

  try {
    if (client_order_uuid) {
      const existingByUuid = await findOrderByClientUuid(connection, client_order_uuid);
      if (existingByUuid) {
        return res.status(200).json({ success: true, orderId: existingByUuid.id, id: existingByUuid.id, status: existingByUuid.status, duplicate: true });
      }
    }
    if (status === 'open' && ticket_name) {
      const dup = await findDuplicateTicket(connection, { branch_id, pos_device_id, name: ticket_name });
      if (dup) {
        return res.status(409).json({ error: `Ticket name "${ticket_name}" is already in use on this POS device.` });
      }
    }
    await connection.beginTransaction();

    const money = normalizeOrderMoney({
      items: Array.isArray(items) ? items : [],
      totalAmount: total_amount,
      discountAmount: discount_amount || 0
    });
    const finalStatus = status || 'paid';
    const hasExplicitPayments = Object.prototype.hasOwnProperty.call(req.body, 'payments');
    const normalizedPayments = finalStatus === 'paid'
      ? validatePayments(
          hasExplicitPayments ? payments : [{ method: payment_method || 'cash', amount: money.totalAmount }],
          money.totalAmount
        )
      : [];

    // Snapshot discount name if discount_id provided
    let discountNameSnapshot = String(discount_name || '').trim() || null;
    if (discount_id) {
      const [dRows] = await connection.query('SELECT name FROM discounts WHERE id = ?', [discount_id]);
      if (dRows.length > 0) discountNameSnapshot = dRows[0].name;
    }

    const [orderResult] = await connection.execute(
      'INSERT INTO orders (user_id, table_id, customer_id, dining_option_id, ticket_name, total_amount, gross_amount, net_amount, status, discount_id, discount_name, discount_amount, branch_id, pax, pos_device_id, client_order_uuid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [user_id, table_id || null, customer_id || null, dining_option_id || null, ticket_name || null, money.totalAmount, money.grossAmount, money.netAmount, finalStatus, discount_id || null, discountNameSnapshot, money.discountAmount, branch_id || null, pax || 1, pos_device_id || null, client_order_uuid || null]
    );
    const orderId = orderResult.insertId;

    // Snapshot each item's current cost, name, and customization so subsequent product edits never alter done orders
    for (let item of items) {
      let itemCost = parseFloat(item.cost || 0);
      let itemName = item.name || null;

      if (!itemCost || !itemName) {
        const [prodRows] = await connection.query('SELECT name, cost FROM products WHERE id = ?', [item.id]);
        if (prodRows.length > 0) {
          if (!itemName) itemName = prodRows[0].name;
          if (!itemCost) itemCost = parseFloat(prodRows[0].cost || 0);
        }
      }

      await connection.execute(
        'INSERT INTO order_items (order_id, product_id, product_name, variant_id, quantity, price_at_time, cost_at_time, notes, customization) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [orderId, item.id, itemName, item.variant_id || null, item.quantity, item.price, itemCost, item.comment || item.notes || null, packCustomization(item)]
      );
    }

    const isPaid = finalStatus === 'paid';

    if (isPaid) {
      if (normalizedPayments.length > 0) {
        let totalCash = 0;
        for (let payment of normalizedPayments) {
          await connection.execute(
            'INSERT INTO payments (order_id, payment_method, amount_paid) VALUES (?, ?, ?)',
            [orderId, payment.method, payment.amount]
          );
          if (payment.method.toLowerCase() === 'cash') {
            totalCash += parseFloat(payment.amount);
          }
        }
        if (shift_id && totalCash !== 0) {
          await connection.execute(
            'UPDATE pos_shifts SET cash_payments = cash_payments + ? WHERE id = ?',
            [totalCash, shift_id]
          );
        }
      }

      // Deduct stock for tracked items upon payment
      const trackedItemIds = new Set();
      for (let item of items) {
        const result = await deductTrackedStock(connection, item, {
          branchId: branch_id,
          employeeName: 'POS Cashier',
          reason: `Sale Order #${orderId}`
        });
        if (result.tracked) trackedItemIds.add(result.productId);
      }
      if (trackedItemIds.size > 0) {
        checkAndSendLowStockAlert([...trackedItemIds], branch_id).catch(e => console.error(e));
      }
    }

    await connection.commit();
    res.status(201).json({ success: true, orderId });
  } catch (error) {
    await connection.rollback();
    if (client_order_uuid && isClientOrderUuidConflict(error)) {
      const existingByUuid = await findOrderByClientUuid(connection, client_order_uuid);
      if (existingByUuid) {
        return res.status(200).json({ success: true, orderId: existingByUuid.id, id: existingByUuid.id, status: existingByUuid.status, duplicate: true });
      }
    }
    console.error("Order creation failed:", error);
    const statusCode = error instanceof OrderValidationError ? 400 : error instanceof InventoryConflictError ? 409 : 500;
    res.status(statusCode).json({
      error: error instanceof OrderValidationError || error instanceof InventoryConflictError ? error.message : 'Failed to process order.'
    });
  } finally {
    connection.release();
  }
});

router.get('/open', async (req, res) => {
  try {
    const branchId = req.query.branch_id;
    const branchIdsStr = req.query.branch_ids;
    const includeKds = req.query.include_kds === '1';
    const statusFilter = includeKds
      ? `(o.status = 'open' OR (o.status = 'paid' AND COALESCE(o.kds_status, 'pending') != 'served'))`
      : `o.status = 'open'`;
    let query = `SELECT o.*, COALESCE(NULLIF(u.name, ''), u.username, 'Unknown') as employee_name, COALESCE(NULLIF(o.discount_name, ''), d.name) as discount_name, d.type as discount_type, d.value as discount_value, c.name as customer_name, do.name as dining_option_name
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       LEFT JOIN discounts d ON o.discount_id = d.id
       LEFT JOIN customers c ON o.customer_id = c.id
       LEFT JOIN dining_options do ON o.dining_option_id = do.id
       WHERE ${statusFilter}`;
    const params = [];
    
    if (branchId) {
        query += ` AND o.branch_id = ?`;
        params.push(branchId);
    } else if (branchIdsStr) {
        const bIds = branchIdsStr.split(',').map(Number);
        if(bIds.length > 0) {
            query += ` AND o.branch_id IN (?)`;
            params.push(bIds);
        } else {
            query += ` AND 1=0 `;
        }
    }
    
    query += ` ORDER BY o.created_at DESC`;

    const [orders] = await db.execute(query, params);

    // Fetch items for each order
    for (let order of orders) {
      const [items] = await db.execute(
        `SELECT oi.*, p.name 
         FROM order_items oi
         JOIN products p ON oi.product_id = p.id
         WHERE oi.order_id = ?`,
        [order.id]
      );
      // Map to frontend expected format
      order.items = items.map(unpackItem);
    }

    res.json(orders);
  } catch (error) {
    console.error("Failed to fetch open tickets:", error);
    res.status(500).json({ error: 'Failed to fetch open tickets.', details: error.message });
  }
});

router.get('/history', async (req, res) => {
  try {
    const branchId = req.query.branch_id;
    let query = `
       SELECT o.*, COALESCE(NULLIF(u.name, ''), u.username, 'Unknown') as employee_name, COALESCE(NULLIF(o.discount_name, ''), d.name) as discount_name, c.name as customer_name, b.name as branch_name, do.name as dining_option_name, pd.name as pos_device_name
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       LEFT JOIN discounts d ON o.discount_id = d.id
       LEFT JOIN customers c ON o.customer_id = c.id
       LEFT JOIN branches b ON o.branch_id = b.id
       LEFT JOIN dining_options do ON o.dining_option_id = do.id
       LEFT JOIN pos_devices pd ON o.pos_device_id = pd.id
       WHERE o.status IN ('paid', 'refunded')
    `;
    const params = [];
    
    if (branchId) {
        query += ` AND o.branch_id = ?`;
        params.push(branchId);
    }
    
    query += ` ORDER BY o.created_at DESC LIMIT 100`;

    const [orders] = await db.execute(query, params);

    for (let order of orders) {
      const [items] = await db.execute(
        `SELECT oi.*, p.name 
         FROM order_items oi
         JOIN products p ON oi.product_id = p.id
         WHERE oi.order_id = ?`,
        [order.id]
      );
      order.items = items.map(unpackItem);

      const [payments] = await db.execute(
        `SELECT * FROM payments WHERE order_id = ?`,
        [order.id]
      );
      order.payments = payments;
    }

    res.json(orders);
  } catch (error) {
    console.error("Failed to fetch history tickets:", error);
    res.status(500).json({ error: 'Failed to fetch history tickets.', details: error.message });
  }
});

router.post('/:id/checkout', async (req, res) => {
  const orderId = req.params.id;
  const { shift_id, payment_method, amount_tendered, payments, total_amount, discount_id, discount_name, discount_amount, pos_device_id } = req.body;
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    // Check if order is already finalized to enforce transaction immutability
    const existingOrder = await lockOrderForUpdate(connection, orderId);
    if (!existingOrder) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existingOrder.status === 'paid' || existingOrder.status === 'refunded') {
      await connection.rollback();
      return res.status(400).json({ error: 'This transaction is already finalized and cannot be modified.' });
    }

    // Snapshot discount name if applied
    let discountNameSnapshot = String(discount_name || existingOrder.discount_name || '').trim() || null;
    if (discount_id) {
      const [dRows] = await connection.query('SELECT name FROM discounts WHERE id = ?', [discount_id]);
      if (dRows.length > 0) discountNameSnapshot = dRows[0].name;
    }

    // Ensure all order items have product_name and cost_at_time snapshotted
    const [orderItemsRows] = await connection.query(
      `SELECT oi.id, oi.product_id, oi.product_name, oi.variant_id, oi.quantity, oi.price_at_time, oi.cost_at_time, p.name as current_name, p.cost as current_cost
       FROM order_items oi
       JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [orderId]
    );

    const money = normalizeOrderMoney({
      items: orderItemsRows,
      totalAmount: total_amount,
      discountAmount: discount_amount || 0
    });
    const hasExplicitPayments = Object.prototype.hasOwnProperty.call(req.body, 'payments');
    const normalizedPayments = validatePayments(
      hasExplicitPayments ? payments : [{ method: payment_method || 'cash', amount: money.totalAmount }],
      money.totalAmount
    );

    for (let oi of orderItemsRows) {
      const pName = oi.product_name || oi.current_name;
      const pCost = parseFloat(oi.cost_at_time) || parseFloat(oi.current_cost || 0);
      await connection.query(
        'UPDATE order_items SET product_name = ?, cost_at_time = ? WHERE id = ?',
        [pName, pCost, oi.id]
      );
    }

    // Update order status to paid with immutable snapshot, preserving or setting pos_device_id
    const finalDeviceId = pos_device_id || existingOrder.pos_device_id || null;
    await connection.execute(
      'UPDATE orders SET status = ?, total_amount = ?, gross_amount = ?, net_amount = ?, discount_id = ?, discount_name = ?, discount_amount = ?, pos_device_id = ? WHERE id = ?',
      ['paid', money.totalAmount, money.grossAmount, money.netAmount, discount_id || null, discountNameSnapshot, money.discountAmount, finalDeviceId, orderId]
    );

    if (normalizedPayments.length > 0) {
      let totalCash = 0;
      for (let payment of normalizedPayments) {
        await connection.execute(
          'INSERT INTO payments (order_id, payment_method, amount_paid) VALUES (?, ?, ?)',
          [orderId, payment.method, payment.amount]
        );
        if (payment.method.toLowerCase() === 'cash') {
          totalCash += parseFloat(payment.amount);
        }
      }
      if (shift_id && totalCash !== 0) {
        await connection.execute(
          'UPDATE pos_shifts SET cash_payments = cash_payments + ? WHERE id = ?',
          [totalCash, shift_id]
        );
      }
    }

    // Deduct stock for tracked items upon ticket checkout
    const trackedItemIds = new Set();
    const [[orderRow]] = await connection.query('SELECT branch_id FROM orders WHERE id = ?', [orderId]);
    const branchId = orderRow ? orderRow.branch_id : null;

    for (let oi of orderItemsRows) {
      const result = await deductTrackedStock(connection, oi, {
        branchId,
        employeeName: 'POS Cashier',
        reason: `Ticket Checkout #${orderId}`
      });
      if (result.tracked) trackedItemIds.add(result.productId);
    }
    if (trackedItemIds.size > 0) {
      checkAndSendLowStockAlert([...trackedItemIds], branchId).catch(e => console.error(e));
    }

    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true, orderId });
  } catch (error) {
    await connection.rollback();
    console.error("Order checkout failed:", error);
    const statusCode = error instanceof OrderValidationError ? 400 : error instanceof InventoryConflictError ? 409 : 500;
    res.status(statusCode).json({
      error: error instanceof OrderValidationError || error instanceof InventoryConflictError ? error.message : 'Failed to checkout open ticket.'
    });
  } finally {
    connection.release();
  }
});

// Delete open ticket (Reject deletion if order is paid/done to guarantee immutability)
router.delete('/:id', async (req, res) => {
  const { reason, manager_pin } = req.body || {};
  const connection = await db.getConnection();
  try {
    const [[existing]] = await connection.query('SELECT status, total_amount FROM orders WHERE id = ?', [req.params.id]);
    if (existing && (existing.status === 'paid' || existing.status === 'refunded')) {
      return res.status(403).json({ error: 'Completed and finalized orders are immutable and cannot be deleted.' });
    }

    const { validateVoidAuditInput } = require('../lib/kdsVoid');
    const { PinRateLimiter } = require('../lib/authMiddleware');
    const bcrypt = require('bcryptjs');
    const voidPinLimiter = global.__sposVoidPinLimiter || (global.__sposVoidPinLimiter = new PinRateLimiter({ maxAttempts: 5, windowMs: 5 * 60 * 1000 }));
    const lockKey = `void:${req.user?.id || req.ip || 'anon'}`;

    if (reason || manager_pin !== undefined) {
      if (voidPinLimiter.isLocked(lockKey)) {
        return res.status(429).json({ error: 'Too many failed manager PIN attempts. Please try again in 5 minutes.' });
      }
      const audit = validateVoidAuditInput({ reason });
      if (!manager_pin) {
        return res.status(400).json({ error: 'Manager PIN is required to void/delete a ticket.' });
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

      await connection.beginTransaction();
      await connection.execute(
        'INSERT INTO void_audit_logs (order_id, action_type, reason, authorized_by_user_id, authorized_by_name, amount) VALUES (?, ?, ?, ?, ?, ?)',
        [req.params.id, 'delete_ticket', audit.reason, matchedManager.id, matchedManager.name || matchedManager.username, existing?.total_amount || 0]
      );
    } else {
      await connection.beginTransaction();
    }

    await connection.execute('DELETE FROM order_items WHERE order_id = ?', [req.params.id]);
    await connection.execute('DELETE FROM orders WHERE id = ?', [req.params.id]);
    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true });
  } catch (error) {
    await connection.rollback();
    res.status(400).json({ error: error.message || 'Failed to delete ticket.' });
  } finally {
    connection.release();
  }
});

// Assign ticket to employee
router.put('/:id/assign', async (req, res) => {
  try {
    const { user_id } = req.body;
    await db.execute('UPDATE orders SET user_id = ? WHERE id = ?', [user_id, req.params.id]);
    orderEvents.emit('update');
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: 'Failed to assign ticket.' });
  }
});

// Merge ticket into another ticket
router.post('/:id/merge', async (req, res) => {
  const { target_order_id, delete_source } = req.body;
  const source_id = req.params.id;
  const connection = await db.getConnection();
  try {
    if (String(source_id) === String(target_order_id)) {
      throw new OrderValidationError('A ticket cannot be merged into itself.');
    }
    await connection.beginTransaction();
    const [ordersToMerge] = await connection.query(
      'SELECT * FROM orders WHERE id IN (?, ?) FOR UPDATE',
      [source_id, target_order_id]
    );
    const sourceOrder = ordersToMerge.find(order => String(order.id) === String(source_id));
    const targetOrder = ordersToMerge.find(order => String(order.id) === String(target_order_id));
    if (!sourceOrder || !targetOrder) {
      throw new OrderValidationError('Both open tickets are required for a merge.');
    }
    if (sourceOrder.status !== 'open' || targetOrder.status !== 'open') {
      throw new OrderValidationError('Only open tickets can be merged.');
    }
    if (String(sourceOrder.branch_id ?? '') !== String(targetOrder.branch_id ?? '')) {
      throw new OrderValidationError('Tickets from different branches cannot be merged.');
    }

    // Move items to target_order_id
    await connection.execute('UPDATE order_items SET order_id = ? WHERE order_id = ?', [target_order_id, source_id]);
    
    // Recalculate target order totals
    const [targetItems] = await connection.execute('SELECT quantity, price_at_time FROM order_items WHERE order_id = ?', [target_order_id]);
    const itemGross = ticketGrossAmount(targetItems);
    const savedMergedGross = Number(sourceOrder.gross_amount || 0) + Number(targetOrder.gross_amount || 0);
    const mergedGross = savedMergedGross > 0 ? savedMergedGross : itemGross;
    const mergedDiscount = Number(sourceOrder.discount_amount || 0) + Number(targetOrder.discount_amount || 0);
    const mergedTotals = allocateSplitTotals([mergedGross], mergedDiscount)[0];
    const sameDiscount = String(sourceOrder.discount_id ?? '') === String(targetOrder.discount_id ?? '');
    const discountNames = [targetOrder.discount_name, sourceOrder.discount_name].filter(Boolean);
    const combinedDiscountName = [...new Set(discountNames)].join(' + ') || null;

    await connection.execute(
      `UPDATE orders
       SET total_amount = ?, gross_amount = ?, net_amount = ?, discount_amount = ?,
           discount_id = ?, discount_name = ?, pax = ?, table_id = ?, customer_id = ?,
           dining_option_id = ?, pos_device_id = ?
       WHERE id = ?`,
      [
        mergedTotals.totalAmount,
        mergedTotals.grossAmount,
        mergedTotals.netAmount,
        mergedTotals.discountAmount,
        sameDiscount ? targetOrder.discount_id : null,
        combinedDiscountName,
        Number(targetOrder.pax || 1) + Number(sourceOrder.pax || 1),
        targetOrder.table_id ?? sourceOrder.table_id ?? null,
        targetOrder.customer_id ?? sourceOrder.customer_id ?? null,
        targetOrder.dining_option_id ?? sourceOrder.dining_option_id ?? null,
        targetOrder.pos_device_id ?? sourceOrder.pos_device_id ?? null,
        target_order_id
      ]
    );
    
    if (delete_source) {
      await connection.execute('DELETE FROM orders WHERE id = ?', [source_id]);
    } else {
      await connection.execute(
        'UPDATE orders SET total_amount = 0, gross_amount = 0, net_amount = 0, discount_amount = 0, discount_id = NULL, discount_name = NULL WHERE id = ?',
        [source_id]
      );
    }
    
    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true });
  } catch (error) {
    await connection.rollback();
    res.status(error instanceof OrderValidationError ? 400 : 500).json({
      error: error instanceof OrderValidationError ? error.message : 'Failed to merge ticket.'
    });
  } finally {
    connection.release();
  }
});

// Split ticket
router.post('/:id/split', async (req, res) => {
  const source_id = req.params.id;
  const { tickets } = req.body;
  const connection = await db.getConnection();
  
  try {
    await connection.beginTransaction();
    
    // Get original order details to copy to new tickets
    const [originalOrderRows] = await connection.execute('SELECT * FROM orders WHERE id = ? FOR UPDATE', [source_id]);
    if (originalOrderRows.length === 0) throw new OrderValidationError('Source order not found.');
    const originalOrder = originalOrderRows[0];
    if (originalOrder.status !== 'open') {
      throw new OrderValidationError('Only open tickets can be split.');
    }

    const includedTickets = (Array.isArray(tickets) ? tickets : []).filter(
      ticket => ticket.is_original || (Array.isArray(ticket.items) && ticket.items.length > 0)
    );
    if (includedTickets.length === 0) {
      throw new OrderValidationError('At least one ticket with items is required.');
    }
    if (includedTickets.filter(ticket => ticket.is_original).length !== 1) {
      throw new OrderValidationError('A split must keep exactly one original ticket.');
    }
    const ticketNames = includedTickets
      .map(ticket => String(ticket.ticket_name || '').trim().toLowerCase())
      .filter(Boolean);
    if (new Set(ticketNames).size !== ticketNames.length) {
      throw new OrderValidationError('Split ticket names must be unique.');
    }
    for (const ticket of includedTickets) {
      if (!String(ticket.ticket_name || '').trim()) continue;
      const duplicate = await findDuplicateTicket(connection, {
        branch_id: originalOrder.branch_id,
        pos_device_id: originalOrder.pos_device_id,
        name: ticket.ticket_name,
        excludeId: source_id
      });
      if (duplicate) {
        throw new OrderValidationError(`Ticket name "${ticket.ticket_name}" is already in use on this POS device.`);
      }
    }
    const itemGrossAmounts = includedTickets.map(ticket => ticketGrossAmount(ticket.items || []));
    const sourceGross = Number(originalOrder.gross_amount || 0) || itemGrossAmounts.reduce((sum, amount) => sum + amount, 0);
    const grossAmounts = allocateAmountByWeights(itemGrossAmounts, sourceGross);
    const allocatedTotals = allocateSplitTotals(grossAmounts, originalOrder.discount_amount || 0);
    const metadata = copyableTicketFields(originalOrder);
    
    // 1. Delete all current order_items for source_id
    await connection.execute('DELETE FROM order_items WHERE order_id = ?', [source_id]);
    
    for (let index = 0; index < includedTickets.length; index += 1) {
      const ticket = includedTickets[index];
      const totals = allocatedTotals[index];
      
      let target_order_id = source_id;
      
      if (!ticket.is_original) {
        // Create new order
        const [result] = await connection.execute(
          `INSERT INTO orders
           (user_id, table_id, customer_id, ticket_name, status, dining_option_id,
            total_amount, gross_amount, net_amount, discount_id, discount_name,
            discount_amount, branch_id, pax, pos_device_id)
           VALUES (?, ?, ?, ?, 'open', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            metadata.userId,
            metadata.tableId,
            metadata.customerId,
            ticket.ticket_name || null,
            metadata.diningOptionId,
            totals.totalAmount,
            totals.grossAmount,
            totals.netAmount,
            metadata.discountId,
            metadata.discountName,
            totals.discountAmount,
            metadata.branchId,
            metadata.pax,
            metadata.posDeviceId
          ]
        );
        target_order_id = result.insertId;
      } else {
        await connection.execute(
          `UPDATE orders
           SET ticket_name = ?, total_amount = ?, gross_amount = ?, net_amount = ?,
               discount_amount = ?, discount_id = ?, discount_name = ?, pax = ?
           WHERE id = ?`,
          [ticket.ticket_name, totals.totalAmount, totals.grossAmount, totals.netAmount,
            totals.discountAmount, metadata.discountId, metadata.discountName, metadata.pax, source_id]
        );
      }
      
      // Insert items for this ticket
      for (let item of ticket.items || []) {
        // item should have: product_id, variant_id, quantity, price_at_time, cost_at_time, notes
        const qty = parseFloat(item.quantity || 1);
        const price = parseFloat(item.price_at_time || item.price || 0);
        await connection.execute(
          'INSERT INTO order_items (order_id, product_id, product_name, variant_id, quantity, price_at_time, cost_at_time, notes, customization) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [target_order_id, item.product_id || item.id, item.product_name || item.name || null, item.variant_id || null, qty, price, item.cost_at_time || item.cost || 0, item.notes || item.comment || null, packCustomization(item)]
        );
      }
    }
    
    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true });
  } catch (error) {
    await connection.rollback();
    console.error('Split ticket error:', error);
    res.status(error instanceof OrderValidationError ? 400 : 500).json({
      error: error instanceof OrderValidationError ? error.message : 'Failed to split ticket.'
    });
  } finally {
    connection.release();
  }
});

// Update order (edit ticket name, items, table, etc.)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { ticket_name, table_id, customer_id, items, total_amount, dining_option_id, discount_id, discount_name, discount_amount, pax, pos_device_id, branch_id, expected_updated_at } = req.body;
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    // Enforce transaction immutability: Done orders can never be edited or retroactively changed
    const [[existingOrder]] = await connection.query('SELECT status, branch_id, pos_device_id, discount_name, updated_at FROM orders WHERE id = ? FOR UPDATE', [id]);
    if (!existingOrder) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }
    if (existingOrder.status !== 'open') {
      await connection.rollback();
      return res.status(400).json({ error: 'Completed transactions are immutable and cannot be updated.' });
    }
    if (isStaleTicketUpdate(existingOrder.updated_at, expected_updated_at)) {
      await connection.rollback();
      return res.status(409).json({
        error: 'Ticket was modified by another cashier or tab. Please reload.',
        code: 'STALE_TICKET',
        updated_at: existingOrder.updated_at
      });
    }

    if (ticket_name) {
      const dup = await findDuplicateTicket(connection, {
        branch_id: existingOrder.branch_id || branch_id,
        pos_device_id: existingOrder.pos_device_id || pos_device_id,
        name: ticket_name,
        excludeId: id
      });
      if (dup) {
        await connection.rollback();
        return res.status(409).json({ error: `Ticket name "${ticket_name}" is already in use on this POS device.` });
      }
    }

    let effectiveDiscountAmount = discount_amount || 0;
    let discountNameSnapshot = String(discount_name || existingOrder.discount_name || '').trim() || null;
    if (discount_id) {
      const [discountRows] = await connection.query('SELECT name, type, value FROM discounts WHERE id = ?', [discount_id]);
      if (discountRows[0]) {
        discountNameSnapshot = discountRows[0].name || null;
        if (discountRows[0].type === 'percentage') {
          const itemList = Array.isArray(items) ? items : [];
          const rawGross = itemList.reduce((sum, it) => sum + Number(it.price || 0) * Number(it.quantity || 1), 0);
          const recalc = recalculatePercentageDiscount(rawGross, discountRows[0]);
          if (recalc !== null) effectiveDiscountAmount = recalc;
        }
      }
    }

    const money = normalizeOrderMoney({
      items: Array.isArray(items) ? items : [],
      totalAmount: total_amount,
      discountAmount: effectiveDiscountAmount
    });

    await connection.execute(
      'UPDATE orders SET ticket_name = ?, table_id = ?, customer_id = ?, total_amount = ?, gross_amount = ?, net_amount = ?, dining_option_id = ?, discount_id = ?, discount_name = ?, discount_amount = ?, pax = ?, pos_device_id = COALESCE(pos_device_id, ?) WHERE id = ?',
      [ticket_name, table_id || null, customer_id || null, money.totalAmount, money.grossAmount, money.netAmount, dining_option_id || null, discount_id || null, discountNameSnapshot, money.discountAmount, pax || 1, pos_device_id || null, id]
    );

    if (items && Array.isArray(items)) {
      await connection.execute('DELETE FROM order_items WHERE order_id = ?', [id]);
      for (let item of items) {
        let itemCost = parseFloat(item.cost_at_time ?? item.cost ?? 0);
        let itemName = item.product_name || item.name || null;
        if (!itemName || !itemCost) {
          const [productRows] = await connection.query('SELECT name, cost FROM products WHERE id = ?', [item.id]);
          itemName ||= productRows[0]?.name || null;
          if (!itemCost) itemCost = parseFloat(productRows[0]?.cost || 0);
        }
        await connection.execute(
          'INSERT INTO order_items (order_id, product_id, product_name, variant_id, quantity, price_at_time, cost_at_time, notes, customization) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [id, item.id, itemName, item.variant_id || null, item.quantity, item.price, itemCost, item.comment || item.notes || null, packCustomization(item)]
        );
      }
    }

    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true });
  } catch (error) {
    await connection.rollback();
    console.error("Update order failed:", error);
    res.status(error instanceof OrderValidationError ? 400 : 500).json({
      error: error instanceof OrderValidationError ? error.message : 'Failed to update order.'
    });
  } finally {
    connection.release();
  }
});

// Refund order (100% full or partial refund logic: restores inventory, updates pos_shifts cash_refunds, sets status='refunded', logs inventory history)
router.post('/:id/refund', async (req, res) => {
  const { id } = req.params;
  const { refund_amount, reason, shift_id, restock_items } = req.body;
  const connection = await db.getConnection();

  try {
    await connection.beginTransaction();

    const order = await lockOrderForUpdate(connection, id);
    if (!order) {
      await connection.rollback();
      return res.status(404).json({ error: 'Order not found' });
    }

    if (order.status !== 'paid') {
      await connection.rollback();
      return res.status(400).json({ error: `Cannot refund order with status "${order.status}". Only paid orders can be refunded.` });
    }

    const currentRefund = parseFloat(order.refund_amount || 0);
    const maxRefundable = parseFloat(order.total_amount || 0) - currentRefund;
    const requestedRefund = refund_amount !== undefined ? parseFloat(refund_amount) : maxRefundable;

    if (requestedRefund <= 0 || requestedRefund > (maxRefundable + 0.01)) {
      await connection.rollback();
      return res.status(400).json({ error: `Invalid refund amount. Maximum refundable is ₱${maxRefundable.toFixed(2)}` });
    }

    const newRefundTotal = currentRefund + requestedRefund;
    const isFullRefund = newRefundTotal >= (parseFloat(order.total_amount || 0) - 0.01);

    // Update order status and refund amount
    await connection.execute(
      'UPDATE orders SET refund_amount = ?, status = ? WHERE id = ?',
      [newRefundTotal, isFullRefund ? 'refunded' : 'paid', id]
    );

    // If order was paid via cash, update shift's cash_refunds
    const [payments] = await connection.query('SELECT * FROM payments WHERE order_id = ?', [id]);
    const hasCash = payments.some(p => p.payment_method && p.payment_method.toLowerCase() === 'cash');
    const targetShiftId = shift_id || order.shift_id;
    if (hasCash && targetShiftId) {
      await connection.execute(
        'UPDATE pos_shifts SET cash_refunds = cash_refunds + ? WHERE id = ?',
        [requestedRefund, targetShiftId]
      );
    }

    // Restock items back to inventory if restock_items is true (default true)
    if (shouldRestockOrder({ restockItems: restock_items, isFullRefund })) {
      const [orderItems] = await connection.query(
        'SELECT product_id, variant_id, quantity FROM order_items WHERE order_id = ?',
        [id]
      );
      for (let item of orderItems) {
        if (item.product_id) {
          await restoreTrackedStock(connection, item, {
            branchId: order.branch_id,
            employeeName: 'POS Cashier',
            reason: `Refund Order #${id} (${reason || 'Customer refund'})`
          });
        }
      }
    }

    await connection.commit();
    orderEvents.emit('update');
    res.json({ success: true, message: `Successfully refunded ₱${requestedRefund.toFixed(2)}`, refund_amount: requestedRefund, new_status: isFullRefund ? 'refunded' : 'paid' });
  } catch (error) {
    await connection.rollback();
    console.error('Refund processing error:', error);
    res.status(500).json({ error: 'Failed to process refund: ' + error.message });
  } finally {
    connection.release();
  }
});

// Send digital receipt via email to customer
router.post('/:id/email', async (req, res) => {
  const { id } = req.params;
  const { email } = req.body;

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Valid email address is required' });
  }

  try {
    const [[order]] = await db.query(
      `SELECT o.*, 
              IFNULL(u.name, u.username) as employee_name,
              c.name as customer_name,
              b.name as branch_name,
              b.address as branch_address,
              b.phone as branch_phone,
              pd.name as pos_device_name,
              dop.name as dining_option_name
       FROM orders o
       LEFT JOIN users u ON o.user_id = u.id
       LEFT JOIN customers c ON o.customer_id = c.id
       LEFT JOIN branches b ON o.branch_id = b.id
       LEFT JOIN pos_devices pd ON o.pos_device_id = pd.id
       LEFT JOIN dining_options dop ON o.dining_option_id = dop.id
       WHERE o.id = ?`,
      [id]
    );

    if (!order) return res.status(404).json({ error: 'Order not found' });

    const [items] = await db.query(
      `SELECT oi.*, COALESCE(oi.product_name, p.name) as item_name 
       FROM order_items oi
       LEFT JOIN products p ON oi.product_id = p.id
       WHERE oi.order_id = ?`,
      [id]
    );

    const [payments] = await db.query('SELECT * FROM payments WHERE order_id = ?', [id]);

    const nodemailer = require('nodemailer');
    const transporter = nodemailer.createTransport({
      host: 'smtp.hostinger.com',
      port: 465,
      secure: true,
      auth: {
        user: 'noreply@silingan.online',
        pass: 'SilinganCucina2026!'
      },
      tls: { rejectUnauthorized: false }
    });

    const storeName = order.branch_name || 'SILINGAN GASTRO';
    const totalFormatted = '₱' + parseFloat(order.total_amount).toFixed(2);
    const dateFormatted = new Date(order.created_at).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

    const itemsHtml = items.map(item => `
      <tr>
        <td style="padding: 10px 12px; border-bottom: 1px solid #2d2d2d; color: #f1f5f9; font-size: 13px;">
          ${parseFloat(item.quantity)}x ${item.item_name}
          ${item.notes ? `<br><small style="color: #94a3b8;">${item.notes}</small>` : ''}
        </td>
        <td style="padding: 10px 12px; border-bottom: 1px solid #2d2d2d; color: #f1f5f9; text-align: right; font-size: 13px; font-weight: 600;">
          ₱${(parseFloat(item.price_at_time) * parseFloat(item.quantity)).toFixed(2)}
        </td>
      </tr>
    `).join('');

    const paymentsHtml = payments.map(p => `
      <tr>
        <td style="padding: 6px 12px; color: #94a3b8; font-size: 13px; text-transform: capitalize;">${p.payment_method}</td>
        <td style="padding: 6px 12px; color: #f1f5f9; text-align: right; font-size: 13px; font-weight: 600;">₱${parseFloat(p.amount_paid).toFixed(2)}</td>
      </tr>
    `).join('');

    const mailHtml = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0f1115; color: #f8fafc; padding: 32px 16px;">
        <div style="max-width: 480px; margin: 0 auto; background: #1a1e26; border-radius: 16px; border: 1px solid #2e3544; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
          <div style="background: linear-gradient(135deg, #1e2430 0%, #151820 100%); padding: 28px 24px; text-align: center; border-bottom: 2px solid #FBBD05;">
            <h1 style="margin: 0; color: #FBBD05; font-size: 22px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;">${storeName}</h1>
            <p style="margin: 6px 0 0; color: #94a3b8; font-size: 12px;">${order.branch_address || ''}</p>
            <div style="display: inline-block; margin-top: 14px; background: rgba(251, 189, 5, 0.1); border: 1px solid rgba(251, 189, 5, 0.3); border-radius: 20px; padding: 4px 14px; font-size: 11px; font-weight: 700; color: #FBBD05; text-transform: uppercase;">
              Receipt #POS-${order.id}
            </div>
          </div>

          <div style="padding: 20px 24px; background: #161920; border-bottom: 1px solid #2e3544; font-size: 12px; color: #94a3b8;">
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span>Date:</span> <strong style="color: #f1f5f9;">${dateFormatted}</strong>
            </div>
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span>Cashier:</span> <strong style="color: #f1f5f9;">${order.employee_name || 'Cashier'}</strong>
            </div>
            ${order.pos_device_name ? `
            <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
              <span>POS Device:</span> <strong style="color: #FBBD05;">${order.pos_device_name}</strong>
            </div>` : ''}
            ${order.dining_option_name ? `
            <div style="display: flex; justify-content: space-between;">
              <span>Dining Option:</span> <strong style="color: #f1f5f9;">${order.dining_option_name}</strong>
            </div>` : ''}
          </div>

          <div style="padding: 16px 24px;">
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="border-bottom: 1px solid #2e3544;">
                  <th style="padding: 8px 12px; text-align: left; color: #94a3b8; font-size: 11px; text-transform: uppercase;">Item</th>
                  <th style="padding: 8px 12px; text-align: right; color: #94a3b8; font-size: 11px; text-transform: uppercase;">Amount</th>
                </tr>
              </thead>
              <tbody>
                ${itemsHtml}
              </tbody>
            </table>
          </div>

          <div style="padding: 16px 24px; background: #13161c; border-top: 1px solid #2e3544;">
            <table style="width: 100%;">
              <tr>
                <td style="padding: 4px 12px; color: #94a3b8; font-size: 13px;">Subtotal</td>
                <td style="padding: 4px 12px; color: #f1f5f9; text-align: right; font-size: 13px;">₱${parseFloat(order.gross_amount || order.total_amount).toFixed(2)}</td>
              </tr>
              ${parseFloat(order.discount_amount || 0) > 0 ? `
              <tr>
                <td style="padding: 4px 12px; color: #FBBD05; font-size: 13px;">Discount</td>
                <td style="padding: 4px 12px; color: #FBBD05; text-align: right; font-size: 13px;">-₱${parseFloat(order.discount_amount).toFixed(2)}</td>
              </tr>` : ''}
              ${parseFloat(order.refund_amount || 0) > 0 ? `
              <tr>
                <td style="padding: 4px 12px; color: #f87171; font-size: 13px;">Refunded</td>
                <td style="padding: 4px 12px; color: #f87171; text-align: right; font-size: 13px;">-₱${parseFloat(order.refund_amount).toFixed(2)}</td>
              </tr>` : ''}
              <tr>
                <td style="padding: 12px; color: #ffffff; font-size: 16px; font-weight: 800;">TOTAL</td>
                <td style="padding: 12px; color: #FBBD05; text-align: right; font-size: 18px; font-weight: 800;">${totalFormatted}</td>
              </tr>
            </table>

            <div style="margin-top: 12px; padding-top: 12px; border-top: 1px dashed #2e3544;">
              <table style="width: 100%;">
                ${paymentsHtml}
              </table>
            </div>
          </div>

          <div style="padding: 20px 24px; text-align: center; background: #0f1115; color: #64748b; font-size: 11px;">
            <p style="margin: 0 0 4px;">Thank you for dining with us!</p>
            <p style="margin: 0;">This is your official electronic receipt.</p>
          </div>
        </div>
      </div>
    `;

    await transporter.sendMail({
      from: `"${storeName}" <noreply@silingan.online>`,
      to: email,
      subject: `Your Receipt from ${storeName} (#POS-${order.id})`,
      html: mailHtml
    });

    res.json({ success: true, message: `Receipt sent to ${email}` });
  } catch (error) {
    console.error('Failed to email receipt:', error);
    res.status(500).json({ error: 'Failed to send receipt email: ' + error.message });
  }
});

// POST /api/orders/:id/void-item
const { createVoidItemHandler } = require('../lib/voidItemService');
const { validateVoidAuditInput } = require('../lib/kdsVoid');
const { PinRateLimiter } = require('../lib/authMiddleware');
const bcrypt = require('bcryptjs');
router.post('/:id/void-item', createVoidItemHandler({
  db,
  validateVoidAuditInput,
  PinRateLimiter,
  bcrypt,
  orderEvents
}));

// POST /api/orders/:id/kds-status
router.post('/:id/kds-status', async (req, res) => {
  const { id } = req.params;
  const { kds_status } = req.body || {};
  try {
    const { validateKdsStatus } = require('../lib/kdsVoid');
    const nextStatus = validateKdsStatus(kds_status);
    const isKds = String(req.user?.scope || '').toLowerCase() === 'kds';
    const [result] = isKds
      ? await db.query('UPDATE orders SET kds_status = ? WHERE id = ? AND branch_id = ?', [nextStatus, id, req.user.branch_id])
      : await db.query('UPDATE orders SET kds_status = ? WHERE id = ?', [nextStatus, id]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ success: true, id: Number(id), kds_status: nextStatus });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Invalid KDS status' });
  }
});

module.exports = router;
