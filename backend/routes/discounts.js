const express = require('express');
const router = express.Router();
const pool = require('../db');

// Get all discounts
router.get('/', async (req, res) => {
    try {
        const { branch_id } = req.query;
        let query = 'SELECT * FROM discounts';
        const params = [];
        if (branch_id) {
            query += ' WHERE branch_id = ?';
            params.push(branch_id);
        }
        query += ' ORDER BY name';

        const [rows] = await pool.query(query, params);
        // Convert restricted bit to boolean
        rows.forEach(r => r.restricted = !!r.restricted);
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Create discount
router.post('/', async (req, res) => {
    try {
        const { name, type, value, restricted, branch_id } = req.body;
        const [result] = await pool.query(
            'INSERT INTO discounts (name, type, value, restricted, branch_id) VALUES (?, ?, ?, ?, ?)',
            [name, type, value, restricted ? 1 : 0, branch_id || null]
        );
        res.status(201).json({ id: result.insertId, name, type, value, restricted, branch_id });
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Copy discount to another branch
router.post('/:id/copy', async (req, res) => {
    try {
        const { id } = req.params;
        const { target_branch_id } = req.body;

        if (!target_branch_id) {
            return res.status(400).json({ error: 'target_branch_id is required' });
        }

        // Get source discount
        const [[src]] = await pool.query('SELECT * FROM discounts WHERE id = ?', [id]);
        if (!src) {
            return res.status(404).json({ error: 'Discount not found' });
        }

        // Check if duplicate name already exists in target branch
        const [existing] = await pool.query(
            'SELECT id FROM discounts WHERE branch_id = ? AND LOWER(name) = LOWER(?)',
            [target_branch_id, src.name]
        );
        if (existing.length > 0) {
            return res.status(409).json({ error: `A discount named "${src.name}" already exists in the target branch.` });
        }

        // Insert copy
        const [result] = await pool.query(
            'INSERT INTO discounts (name, type, value, restricted, branch_id) VALUES (?, ?, ?, ?, ?)',
            [src.name, src.type, src.value, src.restricted, target_branch_id]
        );

        res.status(201).json({ success: true, new_id: result.insertId });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to copy discount' });
    }
});

// Update discount
router.put('/:id', async (req, res) => {
    try {
        const { name, type, value, restricted, branch_id } = req.body;
        await pool.query(
            'UPDATE discounts SET name = ?, type = ?, value = ?, restricted = ?, branch_id = COALESCE(?, branch_id) WHERE id = ?',
            [name, type, value, restricted ? 1 : 0, branch_id || null, req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

// Delete discount
router.delete('/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM discounts WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
