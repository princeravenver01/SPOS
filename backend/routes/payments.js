const express = require('express');
const router = express.Router();
const pool = require('../db');

// GET all payment types (includes branch details if assigned, filtered by branch_id if provided)
router.get('/', async (req, res) => {
    try {
        const { branch_id } = req.query;
        let query = `
            SELECT p.*, b.name AS branch_name 
            FROM payment_types p 
            LEFT JOIN branches b ON p.branch_id = b.id
        `;
        const params = [];

        if (branch_id) {
            query += ' WHERE p.branch_id = ?';
            params.push(branch_id);
        }

        query += ' ORDER BY p.id ASC';
        const [payments] = await pool.query(query, params);
        
        const formattedPayments = payments.map(p => ({
            id: p.id,
            type: p.type,
            name: p.name,
            branch_id: p.branch_id,
            branch: p.branch_id ? p.branch_name : 'All Branches'
        }));
        
        res.json(formattedPayments);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST a new payment type
router.post('/', async (req, res) => {
    try {
        const { type, name, branch_id } = req.body;
        
        if (!type || !name) {
            return res.status(400).json({ error: 'Type and name are required' });
        }

        const validBranchId = branch_id ? parseInt(branch_id, 10) : null;

        if (validBranchId) {
            const [existing] = await pool.query(
                'SELECT id FROM payment_types WHERE name = ? AND branch_id = ?',
                [name.trim(), validBranchId]
            );
            if (existing.length > 0) {
                return res.status(400).json({ error: 'Payment type already exists in this branch' });
            }
        }

        const [result] = await pool.query(
            'INSERT INTO payment_types (type, name, branch_id) VALUES (?, ?, ?)',
            [type, name.trim(), validBranchId]
        );
        
        res.status(201).json({ 
            id: result.insertId, 
            type, 
            name: name.trim(), 
            branch_id: validBranchId 
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST copy payment type to other branches
router.post('/:id/copy', async (req, res) => {
    try {
        const { id } = req.params;
        const { target_branch_ids } = req.body; // array of branch IDs

        if (!target_branch_ids || !Array.isArray(target_branch_ids) || target_branch_ids.length === 0) {
            return res.status(400).json({ error: 'Target branches are required' });
        }

        const [sourcePayment] = await pool.query('SELECT * FROM payment_types WHERE id = ?', [id]);
        if (sourcePayment.length === 0) {
            return res.status(404).json({ error: 'Payment type not found' });
        }

        const p = sourcePayment[0];
        let copiedCount = 0;

        for (const targetBranchId of target_branch_ids) {
            const [dup] = await pool.query(
                'SELECT id FROM payment_types WHERE name = ? AND branch_id = ?',
                [p.name, targetBranchId]
            );
            if (dup.length === 0) {
                await pool.query(
                    'INSERT INTO payment_types (type, name, branch_id, is_active) VALUES (?, ?, ?, ?)',
                    [p.type, p.name, targetBranchId, p.is_active || 1]
                );
                copiedCount++;
            }
        }

        res.json({ success: true, copiedCount });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to copy payment type' });
    }
});

// DELETE a payment type
router.delete('/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM payment_types WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Payment type deleted successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
