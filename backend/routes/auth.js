const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcryptjs');
const { signToken, requireAuth, PinRateLimiter } = require('../lib/authMiddleware');

const pinLimiter = new PinRateLimiter({ maxAttempts: 5, windowMs: 5 * 60 * 1000 });

async function verifyStoredCredential(input, storedValue) {
  if (!storedValue) return false;
  const stored = String(storedValue);
  if (stored.startsWith('$2a$') || stored.startsWith('$2b$')) {
    return bcrypt.compare(String(input), stored);
  }
  return stored === String(input);
}

function authCookieOptions(env = process.env) {
  return {
    httpOnly: true,
    secure: String(env.NODE_ENV || '').toLowerCase() === 'production',
    sameSite: 'strict',
    path: '/',
    maxAge: 12 * 60 * 60 * 1000,
  };
}

function publicAuthResult(user) {
  return { success: true, user };
}

function logoutCookieOptions(env = process.env) {
  const { maxAge: _maxAge, ...options } = authCookieOptions(env);
  return options;
}

router.post('/logout', (req, res) => {
  res.clearCookie('spos_token', logoutCookieOptions());
  res.json({ success: true });
});

router.get('/kds-branches', async (_req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT id, name, address, phone, description FROM branches ORDER BY created_at ASC'
    );
    res.json(rows);
  } catch (error) {
    console.error('Failed to load KDS branches:', error);
    res.status(500).json({ error: 'Failed to load branches' });
  }
});

router.post('/kds-login', async (req, res) => {
  const { branch_id, pin } = req.body || {};
  if (!branch_id || !pin) return res.status(400).json({ error: 'Branch and PIN are required' });
  const lockKey = `kds:${req.ip}:${branch_id}`;
  if (pinLimiter.isLocked(lockKey)) {
    return res.status(429).json({ error: 'Too many failed PIN attempts. Please try again in 5 minutes.' });
  }
  try {
    const [rows] = await db.query('SELECT id, name, dashboard_pin FROM branches WHERE id = ?', [branch_id]);
    const branch = rows[0];
    if (!branch || !(await verifyStoredCredential(pin, branch.dashboard_pin))) {
      pinLimiter.recordFailure(lockKey);
      return res.status(401).json({ error: 'Invalid dashboard PIN' });
    }
    pinLimiter.reset(lockKey);
    const token = signToken({ scope: 'kds', role: 'KDS', branch_id: branch.id, name: branch.name });
    res.cookie('spos_token', token, authCookieOptions());
    res.json({ success: true, branch: { id: branch.id, name: branch.name } });
  } catch (error) {
    console.error('KDS login failed:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

// POS PIN login
router.post('/login', async (req, res) => {
  const { username, pin } = req.body;
  
  if (!username || !pin) {
    return res.status(400).json({ error: 'Username and PIN are required' });
  }

  const lockKey = `pos:${String(username).toLowerCase()}`;
  if (pinLimiter.isLocked(lockKey)) {
    return res.status(429).json({ error: 'Too many failed PIN attempts. Please try again in 5 minutes.' });
  }

  try {
    const [rows] = await db.query(`
      SELECT u.id, u.username, u.pin_hash, ar.name as role, ar.permissions, u.name, 
             GROUP_CONCAT(ub.branch_id) as branch_ids
      FROM users u 
      LEFT JOIN access_roles ar ON u.role_id = ar.id 
      LEFT JOIN user_branches ub ON u.id = ub.user_id
      WHERE u.username = ?
      GROUP BY u.id
    `, [username]);
    
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid Username or PIN' });
    }

    const user = rows[0];

    // Verify PIN: support bcrypt hash or plain text PIN
    let pinValid = false;
    if (user.pin_hash) {
      pinValid = await verifyStoredCredential(pin, user.pin_hash);
    }

    if (!pinValid) {
      pinLimiter.recordFailure(lockKey);
      return res.status(401).json({ error: 'Invalid Username or PIN' });
    }

    pinLimiter.reset(lockKey);
    delete user.pin_hash;

    if (typeof user.permissions === 'string') {
      try { user.permissions = JSON.parse(user.permissions); } catch { user.permissions = {}; }
    }
    
    let branches = [];
    if (user.branch_ids) {
        const bIds = user.branch_ids.split(',').map(Number);
        user.branch_ids = bIds;
        if (bIds.length > 0) {
            const [bRows] = await db.query('SELECT id, name FROM branches WHERE id IN (?)', [bIds]);
            branches = bRows;
        }
    } else {
        user.branch_ids = [];
    }
    
    user.branches = branches;
    const token = signToken({ id: user.id, username: user.username, role: user.role, name: user.name, permissions: user.permissions, scope: 'pos' });
    res.cookie('spos_token', token, authCookieOptions());
    res.json(publicAuthResult(user));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Database error' });
  }
});

// Admin login
router.post('/admin-login', async (req, res) => {
  const { username, password } = req.body;
  
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }

  try {
    const [rows] = await db.query(`
      SELECT u.id, u.username, u.password_hash, u.pin_hash, ar.name as role, u.name, ar.permissions,
             GROUP_CONCAT(ub.branch_id) as branch_ids
      FROM users u 
      LEFT JOIN access_roles ar ON u.role_id = ar.id 
      LEFT JOIN user_branches ub ON u.id = ub.user_id
      WHERE u.username = ?
      GROUP BY u.id
    `, [username]);
    
    if (rows.length === 0) {
      return res.status(401).json({ error: 'Invalid credentials or unauthorized' });
    }

    const user = rows[0];

    // Password verification: bcrypt compare or plain-text fallback (with auto-hash migration)
    let passwordValid = false;
    let needsMigration = false;

    if (user.password_hash) {
      if (user.password_hash.startsWith('$2a$') || user.password_hash.startsWith('$2b$')) {
        passwordValid = await bcrypt.compare(password, user.password_hash);
      } else if (user.password_hash === password) {
        passwordValid = true;
        needsMigration = true;
      }
    }

    // Fallback: check pin_hash
    if (!passwordValid && user.pin_hash) {
      if (user.pin_hash.startsWith('$2a$') || user.pin_hash.startsWith('$2b$')) {
        passwordValid = await bcrypt.compare(password, user.pin_hash);
      } else if (user.pin_hash === password) {
        passwordValid = true;
        needsMigration = true;
      }
    }

    if (!passwordValid) {
      return res.status(401).json({ error: 'Invalid credentials or unauthorized' });
    }

    // Auto-migrate unhashed password to strong bcrypt hash
    if (needsMigration) {
      try {
        const hashed = await bcrypt.hash(password, 10);
        await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [hashed, user.id]);
        console.log(`[AUTH] Automatically migrated password to bcrypt hash for user: ${user.username}`);
      } catch (migrateErr) {
        console.error('Failed to auto-migrate password hash:', migrateErr);
      }
    }

    delete user.password_hash;
    delete user.pin_hash;
    
    // Parse permissions and check for backoffice access
    let perms = user.permissions;
    if (typeof perms === 'string') {
        try { perms = JSON.parse(perms); } catch (e) { perms = {}; }
    }
    
    // Determine if they have any backoffice permission, or if they are admin
    const isSuperAdmin = user.role === "Administrator" || user.role === "Manager" || user.role === "admin";
    const backofficePerms = [
        'view_dashboard', 'view_reports', 'manage_inventory', 'manage_categories', 
        'manage_modifiers', 'manage_discounts', 'manage_customers', 'manage_employees', 
        'manage_suppliers', 'manage_purchase_orders', 'manage_access_roles', 'manage_settings'
    ];
    
    let hasBackofficeAccess = isSuperAdmin;
    if (!hasBackofficeAccess && perms) {
        hasBackofficeAccess = backofficePerms.some(p => perms[p] === true || perms[p] === 'true' || perms[p] === 1);
    }
    
    if (!hasBackofficeAccess) {
        return res.status(403).json({ error: 'User does not have back-office permissions' });
    }
    
    user.permissions = perms;

    let branches = [];
    if (user.branch_ids) {
        const bIds = user.branch_ids.split(',').map(Number);
        user.branch_ids = bIds;
        if (bIds.length > 0) {
            const [bRows] = await db.query('SELECT id, name FROM branches WHERE id IN (?)', [bIds]);
            branches = bRows;
        }
    } else {
        user.branch_ids = [];
    }
    
    user.branches = branches;
    const token = signToken({ id: user.id, username: user.username, role: user.role, name: user.name, permissions: user.permissions, scope: 'admin' });
    res.cookie('spos_token', token, authCookieOptions());
    res.json(publicAuthResult(user));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Database error' });
  }
});

// Fetch all users with POS access for dropdown
router.get('/pos-users', async (req, res) => {
  try {
    const branchId = req.query.branch_id;
    const deviceId = req.query.device_id;
    const [rows] = await db.query(`
      SELECT u.username, u.name, ar.name as role_name, ar.permissions, 
             GROUP_CONCAT(DISTINCT ub.branch_id) as branch_ids,
             GROUP_CONCAT(DISTINCT upd.pos_device_id) as pos_device_ids
      FROM users u 
      JOIN access_roles ar ON u.role_id = ar.id 
      LEFT JOIN user_branches ub ON u.id = ub.user_id
      LEFT JOIN user_pos_devices upd ON u.id = upd.user_id
      WHERE u.username IS NOT NULL AND u.username != ''
      GROUP BY u.id
      ORDER BY ar.name ASC, u.name ASC
    `);

    // Filter users whose role has pos_access = true
    const posUsers = rows.filter(row => {
      let perms = row.permissions;
      if (typeof perms === 'string') {
        try { perms = JSON.parse(perms); } catch (e) { return false; }
      }
      const hasPosAccess = perms && (perms.pos_access === true || perms.pos_access === 'true' || perms.pos_access === 1);
      if (!hasPosAccess) return false;
      
      
      if (deviceId) {
          const userDevices = row.pos_device_ids ? String(row.pos_device_ids).split(',') : [];
          if (!userDevices.includes(String(deviceId))) return false;
      } else if (branchId) {
          const userBranches = row.branch_ids ? String(row.branch_ids).split(',') : [];
          if (!userBranches.includes(String(branchId))) return false;
      }
      return true;
    });

    // Group by role_name
    const grouped = posUsers.reduce((acc, user) => {
      if (!acc[user.role_name]) acc[user.role_name] = [];
      acc[user.role_name].push({ username: user.username, name: user.name });
      return acc;
    }, {});

    res.json(grouped);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Database error' });
  }
});

// Fetch all users with Administrator role (for POS Admin approval)
router.get('/admin-users', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query(`
      SELECT u.id, u.username, u.name, ar.name as role_name
      FROM users u
      JOIN access_roles ar ON u.role_id = ar.id
      WHERE LOWER(ar.name) LIKE '%admin%' OR LOWER(ar.name) LIKE '%manager%'
      ORDER BY u.name ASC
    `);
    res.json(rows);
  } catch (error) {
    console.error('Error fetching admin users:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

// Verify Administrator PIN
router.post('/verify-admin-pin', requireAuth, async (req, res) => {
  const { username, pin } = req.body;
  if (!username || !pin) {
    return res.status(400).json({ error: 'Admin username and PIN are required' });
  }
  const lockKey = `admin-approval:${req.user?.id || req.ip}:${String(username).toLowerCase()}`;
  if (pinLimiter.isLocked(lockKey)) {
    return res.status(429).json({ error: 'Too many failed PIN attempts. Please try again in 5 minutes.' });
  }
  try {
    const [rows] = await db.query(`
      SELECT u.id, u.username, u.name, u.pin_hash, ar.name as role_name
      FROM users u
      JOIN access_roles ar ON u.role_id = ar.id
      WHERE u.username = ? 
        AND (LOWER(ar.name) LIKE '%admin%' OR LOWER(ar.name) LIKE '%manager%')
    `, [username]);

    if (rows.length === 0 || !(await verifyStoredCredential(pin, rows[0].pin_hash))) {
      pinLimiter.recordFailure(lockKey);
      return res.status(401).json({ error: 'Invalid Administrator PIN or user is not an administrator' });
    }

    pinLimiter.reset(lockKey);
    const { pin_hash: _pinHash, ...verifiedAdmin } = rows[0];
    res.json({ success: true, verifiedAdmin });
  } catch (error) {
    console.error('Error verifying admin pin:', error);
    res.status(500).json({ error: 'Database error' });
  }
});

module.exports = router;
module.exports.verifyStoredCredential = verifyStoredCredential;
module.exports.authCookieOptions = authCookieOptions;
module.exports.publicAuthResult = publicAuthResult;
module.exports.logoutCookieOptions = logoutCookieOptions;
