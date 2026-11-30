const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcryptjs');

router.get('/', async (req, res) => {
    try {
        const [rows] = await pool.query(`
            SELECT u.id, u.username, u.role_id, ar.name as role, u.name, u.email, u.phone, u.email_notifications, u.created_at,
                   GROUP_CONCAT(DISTINCT ub.branch_id) as branch_ids,
                   GROUP_CONCAT(DISTINCT upd.pos_device_id) as pos_device_ids
            FROM users u 
            LEFT JOIN access_roles ar ON u.role_id = ar.id
            LEFT JOIN user_branches ub ON u.id = ub.user_id
            LEFT JOIN user_pos_devices upd ON u.id = upd.user_id
            GROUP BY u.id
            ORDER BY u.created_at DESC
        `);
        // Format branch_ids and pos_device_ids to array
        const formattedRows = rows.map(r => ({
            ...r,
            email_notifications: Boolean(r.email_notifications),
            branch_ids: r.branch_ids ? String(r.branch_ids).split(',').map(Number) : [],
            pos_device_ids: r.pos_device_ids ? String(r.pos_device_ids).split(',').map(Number) : []
        }));
        res.json(formattedRows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.post('/', async (req, res) => {
    try {
        const { username, pin, password, role_id, name, email, phone, email_notifications, branch_ids, pos_device_ids } = req.body;
        const rawPin = pin || '1234'; 
        const rawPassword = password || rawPin;

        const pin_hash = await bcrypt.hash(String(rawPin), 10);
        const password_hash = await bcrypt.hash(String(rawPassword), 10);
        
        const [result] = await pool.query(
            'INSERT INTO users (username, pin_hash, password_hash, role_id, name, email, phone, email_notifications) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [username, pin_hash, password_hash, role_id, name, email, phone, email_notifications ? 1 : 0]
        );
        
        if (branch_ids && branch_ids.length > 0) {
            const values = branch_ids.map(id => [result.insertId, id]);
            await pool.query('INSERT INTO user_branches (user_id, branch_id) VALUES ?', [values]);
        }

        if (pos_device_ids && pos_device_ids.length > 0) {
            const values = pos_device_ids.map(id => [result.insertId, id]);
            await pool.query('INSERT INTO user_pos_devices (user_id, pos_device_id) VALUES ?', [values]);
        }
        
        res.status(201).json({ id: result.insertId });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Username already exists' });
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.put('/:id', async (req, res) => {
    try {
        const { username, pin, password, role_id, name, email, phone, email_notifications, branch_ids, pos_device_ids } = req.body;
        const userId = req.params.id;
        
        let updates = ['username = ?', 'role_id = ?', 'name = ?', 'email = ?', 'phone = ?', 'email_notifications = ?'];
        let params = [username, role_id, name, email, phone, email_notifications ? 1 : 0];

        if (pin) {
            const pin_hash = await bcrypt.hash(String(pin), 10);
            updates.push('pin_hash = ?');
            params.push(pin_hash);
        }
        if (password) {
            const password_hash = await bcrypt.hash(String(password), 10);
            updates.push('password_hash = ?');
            params.push(password_hash);
        }

        params.push(userId);
        await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
        
        // Update branches
        await pool.query('DELETE FROM user_branches WHERE user_id = ?', [userId]);
        if (branch_ids && branch_ids.length > 0) {
            const values = branch_ids.map(id => [userId, id]);
            await pool.query('INSERT INTO user_branches (user_id, branch_id) VALUES ?', [values]);
        }

        // Update POS devices
        await pool.query('DELETE FROM user_pos_devices WHERE user_id = ?', [userId]);
        if (pos_device_ids && pos_device_ids.length > 0) {
            const values = pos_device_ids.map(id => [userId, id]);
            await pool.query('INSERT INTO user_pos_devices (user_id, pos_device_id) VALUES ?', [values]);
        }
        
        res.json({ success: true });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: 'Username already exists' });
        console.error(err);
        res.status(500).json({ error: 'Server error' });
    }
});

router.delete('/:id', async (req, res) => {
    try {
        await pool.query('DELETE FROM users WHERE id = ?', [req.params.id]);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Server error' });
    }
});

module.exports = router;
