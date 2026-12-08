const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcryptjs');

const INSECURE_DEFAULT_PINS = new Set(['0000', '1234']);

function toPublicBranch(branch) {
    const { dashboard_pin: _dashboardPin, ...safeBranch } = branch || {};
    return safeBranch;
}

function normalizeDashboardPin(value, { required = false } = {}) {
    const pin = value == null ? '' : String(value).trim();
    if (!pin) {
        if (required) throw new Error('Dashboard PIN is required');
        return null;
    }
    if (!/^\d{4}$/.test(pin)) {
        throw new Error('Dashboard PIN must contain exactly 4 digits');
    }
    if (INSECURE_DEFAULT_PINS.has(pin)) {
        throw new Error('Choose a PIN other than 0000 or 1234');
    }
    return pin;
}

async function verifyDashboardPin(input, storedValue) {
    if (!storedValue) return false;
    const stored = String(storedValue);
    if (stored.startsWith('$2a$') || stored.startsWith('$2b$')) {
        return bcrypt.compare(String(input), stored);
    }
    return String(input) === stored;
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

        let pin;
        try {
            pin = normalizeDashboardPin(dashboard_pin, { required: true });
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }
        const pinHash = await bcrypt.hash(pin, 10);

        const [result] = await pool.query(
            `INSERT INTO branches (name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, dashboard_pin, description) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, pinHash, description]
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

        let pin;
        try {
            pin = normalizeDashboardPin(dashboard_pin, { required: false });
        } catch (error) {
            return res.status(400).json({ error: error.message });
        }

        const assignments = [
            'name = ?', 'address = ?', 'provCode = ?', 'cityCode = ?', 'brgyCode = ?',
            'provinceName = ?', 'cityName = ?', 'brgyName = ?', 'postalCode = ?', 'phone = ?',
            'description = ?'
        ];
        const values = [name, address, provCode, cityCode, brgyCode, provinceName, cityName, brgyName, postalCode, phone, description];
        if (pin) {
            assignments.push('dashboard_pin = ?');
            values.push(await bcrypt.hash(pin, 10));
        }
        values.push(id);

        await pool.query(`UPDATE branches SET ${assignments.join(', ')} WHERE id = ?`, values);
        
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
        if (!(await verifyDashboardPin(String(pin).trim(), branch.dashboard_pin))) {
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
module.exports.normalizeDashboardPin = normalizeDashboardPin;
module.exports.verifyDashboardPin = verifyDashboardPin;
