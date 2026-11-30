const express = require('express');
const router = express.Router();
const pool = require('../db');

// GET dining options (isolated per branch if branch_id provided)
router.get('/', async (req, res) => {
    try {
        const { branch_id } = req.query;
        let query = `
            SELECT d.*, b.name AS branch_name
            FROM dining_options d
            LEFT JOIN branches b ON d.branch_id = b.id
        `;
        const params = [];

        if (branch_id) {
            query += ' WHERE d.branch_id = ?';
            params.push(branch_id);
        }

        query += ' ORDER BY d.name ASC';
        const [options] = await pool.query(query, params);
        res.json(options);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST a new dining option
router.post('/', async (req, res) => {
    try {
        const { name, branch_id } = req.body;
        
        if (!name) {
            return res.status(400).json({ error: 'Name is required' });
        }

        const validBranchId = branch_id ? parseInt(branch_id, 10) : null;

        // Check for duplicates in same branch
        if (validBranchId) {
            const [existing] = await pool.query(
                'SELECT id FROM dining_options WHERE name = ? AND branch_id = ?',
                [name.trim(), validBranchId]
            );
            if (existing.length > 0) {
                return res.status(400).json({ error: 'Dining option already exists in this branch' });
            }
        }

        const [result] = await pool.query(
            'INSERT INTO dining_options (name, branch_id, is_active) VALUES (?, ?, 1)',
            [name.trim(), validBranchId]
        );
        
        res.status(201).json({ 
            id: result.insertId, 
            name: name.trim(), 
            branch_id: validBranchId,
            is_active: 1
        });
    } catch (err) {
        console.error(err);
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: 'Dining option already exists' });
        }
        res.status(500).json({ error: 'Server error' });
    }
});

// POST copy dining option to other branches
router.post('/:id/copy', async (req, res) => {
    try {
        const { id } = req.params;
        const { target_branch_ids } = req.body; // array of branch IDs

        if (!target_branch_ids || !Array.isArray(target_branch_ids) || target_branch_ids.length === 0) {
            return res.status(400).json({ error: 'Target branches are required' });
        }

        const [sourceOption] = await pool.query('SELECT * FROM dining_options WHERE id = ?', [id]);
        if (sourceOption.length === 0) {
            return res.status(404).json({ error: 'Dining option not found' });
        }

        const opt = sourceOption[0];
        let copiedCount = 0;

        for (const targetBranchId of target_branch_ids) {
            // Check duplicate
            const [dup] = await pool.query(
                'SELECT id FROM dining_options WHERE name = ? AND branch_id = ?',
                [opt.name, targetBranchId]
            );
            if (dup.length === 0) {
                await pool.query(
                    'INSERT INTO dining_options (name, branch_id, is_active) VALUES (?, ?, ?)',
                    [opt.name, targetBranchId, opt.is_active || 1]
                );
                copiedCount++;
            }
        }

        res.json({ success: true, copiedCount });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Failed to copy dining option' });
    }
});

// DELETE a dining option
router.delete('/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM dining_options WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Dining option deleted successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
