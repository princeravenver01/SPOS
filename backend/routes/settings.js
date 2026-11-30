const express = require('express');
const router = express.Router();
const pool = require('../db');

// Get settings (optionally branch-specific with fallback to global)
router.get('/', async (req, res) => {
    try {
        const { branch_id } = req.query;
        const [rows] = await pool.query('SELECT setting_key, setting_value FROM settings');
        const settings = {};
        rows.forEach(row => {
            settings[row.setting_key] = row.setting_value;
        });

        // If branch_id provided, overlay branch-specific settings e.g. openTicketsConfig_1
        if (branch_id) {
            const prefix = `_${branch_id}`;
            Object.keys(settings).forEach(key => {
                if (key.endsWith(prefix)) {
                    const baseKey = key.slice(0, -prefix.length);
                    settings[baseKey] = settings[key];
                }
            });
        }

        res.json(settings);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

// Update or insert a setting (supports optional branch_id)
router.post('/', async (req, res) => {
    try {
        const { key, value, branch_id } = req.body;
        if (!key) return res.status(400).json({ error: 'Setting key is required' });

        const actualKey = branch_id ? `${key}_${branch_id}` : key;

        await pool.query(
            'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = ?',
            [actualKey, JSON.stringify(value), JSON.stringify(value)]
        );
        res.json({ success: true, key: actualKey });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
