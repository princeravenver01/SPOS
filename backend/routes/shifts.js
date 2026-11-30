const express = require('express');
const router = express.Router();
const db = require('../db');
const { sendShiftNotification } = require('../services/notificationService');
const { buildCurrentShiftLookup } = require('../lib/shiftScope');

// Check current open shift
router.get('/current', async (req, res) => {
    try {
        const { sql, params } = buildCurrentShiftLookup({
            branchId: req.query.branch_id,
            cashierId: req.query.cashier_id,
            posDeviceId: req.query.pos_device_id
        });
        
        const [shifts] = await db.query(sql, params);
        if (shifts.length > 0) {
            res.json({ success: true, shift: shifts[0] });
        } else {
            res.json({ success: false, message: 'No open shift' });
        }
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

// Open a new shift
router.post('/open', async (req, res) => {
    const { cashier_id, cashier_name, starting_cash, branch_id, pos_device_id } = req.body;
    if (!cashier_id || !cashier_name) {
        return res.status(400).json({ error: 'Cashier details required' });
    }

    try {
        // Check if one is already open for this device or cashier
        let existingQuery = 'SELECT * FROM pos_shifts WHERE status = "open" AND branch_id = ?';
        let existingParams = [branch_id];
        if (pos_device_id) {
            existingQuery += ' AND (pos_device_id = ? OR cashier_id = ?)';
            existingParams.push(pos_device_id, cashier_id);
        } else {
            existingQuery += ' AND cashier_id = ?';
            existingParams.push(cashier_id);
        }

        const [existing] = await db.query(existingQuery, existingParams);
        if (existing.length > 0) {
            return res.status(400).json({ error: 'There is already an open shift for this register or cashier' });
        }

        const [result] = await db.query(
            'INSERT INTO pos_shifts (cashier_id, cashier_name, starting_cash, branch_id, pos_device_id) VALUES (?, ?, ?, ?, ?)',
            [cashier_id, cashier_name, starting_cash || 0.00, branch_id || null, pos_device_id || null]
        );
        
        const [newShift] = await db.query('SELECT * FROM pos_shifts WHERE id = ?', [result.insertId]);
        if (newShift.length > 0) {
            sendShiftNotification({ type: 'started', shift: newShift[0] }).catch(e => console.error(e));
        }
        res.json({ success: true, shift: newShift[0] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

// Close shift
router.post('/close', async (req, res) => {
    const { shift_id, expected_cash, actual_cash, difference } = req.body;
    
    try {
        await db.query(
            'UPDATE pos_shifts SET expected_cash = ?, actual_cash = ?, difference = ?, status = "closed", closed_at = CURRENT_TIMESTAMP WHERE id = ?',
            [expected_cash || 0, actual_cash || 0, difference || 0, shift_id]
        );
        const [closedShift] = await db.query('SELECT * FROM pos_shifts WHERE id = ?', [shift_id]);
        if (closedShift.length > 0) {
            sendShiftNotification({ type: 'ended', shift: closedShift[0] }).catch(e => console.error(e));
        }
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Database error' });
    }
});

// Shift History for POS device / branch
router.get('/history', async (req, res) => {
    try {
        const { branch_id, pos_device_id } = req.query;
        let query = 'SELECT s.*, pd.name as pos_device_name, b.name as branch_name FROM pos_shifts s LEFT JOIN pos_devices pd ON s.pos_device_id = pd.id LEFT JOIN branches b ON s.branch_id = b.id WHERE 1=1';
        const params = [];

        if (branch_id) {
            query += ' AND s.branch_id = ?';
            params.push(branch_id);
        }
        if (pos_device_id) {
            query += ' AND (s.pos_device_id = ? OR s.pos_device_id IS NULL)';
            params.push(pos_device_id);
        }

        query += ' ORDER BY s.opened_at DESC LIMIT 50';

        const [history] = await db.query(query, params);
        res.json({ success: true, history });
    } catch (err) {
        console.error('Failed to fetch shift history:', err);
        res.status(500).json({ error: 'Database error' });
    }
});

// POST /api/shifts/cash-movement (Pay In / Pay Out)
router.post('/cash-movement', async (req, res) => {
  const { shift_id, type, amount, reason } = req.body;
  const parsedAmount = Number(amount);
  if (!shift_id || !['pay_in', 'pay_out'].includes(type) || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
    return res.status(400).json({ error: 'Valid shift_id, type (pay_in/pay_out), and positive amount are required' });
  }
  try {
    const col = type === 'pay_in' ? 'paid_in' : 'paid_out';
    const [result] = await db.query(
      `UPDATE shifts SET ${col} = COALESCE(${col}, 0) + ? WHERE id = ? AND closed_at IS NULL`,
      [parsedAmount, shift_id]
    );
    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Open shift not found' });
    }
    const [[updated]] = await db.query('SELECT * FROM shifts WHERE id = ?', [shift_id]);
    res.json({ success: true, shift: updated, reason: reason || null });
  } catch (err) {
    console.error('Cash movement error:', err);
    res.status(500).json({ error: 'Failed to record cash movement' });
  }
});

module.exports = router;

