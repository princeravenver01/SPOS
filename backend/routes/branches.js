const express = require('express');
const router = express.Router();
const pool = require('../db');

function toPublicBranch(branch) {
    const { dashboard_pin: _dashboardPin, ...safeBranch } = branch || {};
    return safeBranch;
}

// GET all branches
router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT id, name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, description, created_at, updated_at FROM branches ORDER BY created_at ASC');
        res.json(rows.map(toPublicBranch));
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// POST a new branch
router.post('/', async (req, res) => {
    try {
        const { name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, dashboard_pin, description } = req.body;
        
        if (!name) {
            return res.status(400).json({ error: 'Name is required' });
        }

        const pin = dashboard_pin && String(dashboard_pin).trim() ? String(dashboard_pin).trim().slice(0, 10) : '1234';

        const [result] = await pool.query(
            `INSERT INTO branches (name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, dashboard_pin, description) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, pin, description]
        );
        
        res.status(201).json({ id: result.insertId, message: 'Branch created successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// PUT (update) an existing branch
router.put('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const { name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, dashboard_pin, description } = req.body;
        
        if (!name) {
            return res.status(400).json({ error: 'Name is required' });
        }

        const pin = dashboard_pin && String(dashboard_pin).trim() ? String(dashboard_pin).trim().slice(0, 10) : '1234';

        await pool.query(
            `UPDATE branches SET 
             name = ?, address = ?, provCode = ?, cityCode = ?, brgyCode = ?, provinceName = ?, cityName = ?, brgyName = ?, postalCode = ?, phone = ?, dashboard_pin = ?, description = ?
             WHERE id = ?`,
            [name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, pin, description, id]
        );
        
        res.json({ success: true, message: 'Branch updated successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Verify live dashboard branch PIN
router.post('/verify-dashboard-pin', async (req, res) => {
    try {
        const { branch_id, pin } = req.body;
        if (!branch_id || !pin) {
            return res.status(400).json({ error: 'Branch ID and PIN are required' });
        }

        const [rows] = await pool.query('SELECT id, name, dashboard_pin FROM branches WHERE id = ?', [branch_id]);
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Branch not found' });
        }

        const branch = rows[0];
        const expectedPin = branch.dashboard_pin || '1234';

        if (String(pin).trim() !== String(expectedPin).trim()) {
            return res.status(401).json({ error: 'Invalid 4-digit Dashboard PIN' });
        }

        res.json({ success: true, branch: { id: branch.id, name: branch.name } });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// DELETE a branch
router.delete('/:id', async (req, res) => {
    try {
        const { id } = req.params;
        await pool.query('DELETE FROM branches WHERE id = ?', [id]);
        res.json({ success: true, message: 'Branch deleted successfully' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
module.exports.toPublicBranch = toPublicBranch;
