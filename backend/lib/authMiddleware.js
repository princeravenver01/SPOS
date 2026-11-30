const crypto = require('crypto');

const DEVELOPMENT_TOKEN_SECRET = 'spos-local-secret-change-in-prod';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

function resolveTokenSecret(env = process.env) {
  return env.JWT_SECRET || env.SESSION_SECRET || DEVELOPMENT_TOKEN_SECRET;
}

function assertSecureAuthConfiguration(env = process.env) {
  if (String(env.NODE_ENV || '').toLowerCase() !== 'production') return;
  const configured = env.JWT_SECRET || env.SESSION_SECRET;
  if (!configured) {
    throw new Error('Production requires JWT_SECRET or SESSION_SECRET');
  }
  if (configured === DEVELOPMENT_TOKEN_SECRET || String(configured).length < 32) {
    throw new Error('Production token secret must be secure and must not use the development placeholder');
  }
}

function base64UrlEncode(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signToken(payload, ttlMs = TOKEN_TTL_MS) {
  const tokenSecret = resolveTokenSecret();
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Date.now();
  const body = base64UrlEncode(JSON.stringify({ ...payload, iat: now, exp: now + ttlMs }));
  const signature = crypto
    .createHmac('sha256', tokenSecret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', tokenSecret)
    .update(`${header}.${body}`)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  if (sig !== expectedSig) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(body));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function extractToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers?.cookie;
  if (typeof cookieHeader === 'string') {
    const match = cookieHeader.match(/(?:^|;\s*)spos_token=([^;]+)/);
    if (match) return decodeURIComponent(match[1]);
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const user = verifyToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  req.user = user;
  return next();
}

function requireRole(...roles) {
  const allowed = roles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const userRole = String(req.user.role || '').toLowerCase();
    if (allowed.length > 0 && !allowed.includes(userRole)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  };
}

function normalizedPermissions(user) {
  const raw = user?.permissions;
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function requirePermission(...permissions) {
  const required = permissions.map((permission) => String(permission));
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const role = String(req.user.role || '').toLowerCase();
    if (['administrator', 'manager', 'admin'].includes(role)) return next();
    const granted = normalizedPermissions(req.user);
    const allowed = required.some((permission) => (
      granted[permission] === true ||
      granted[permission] === 1 ||
      String(granted[permission]).toLowerCase() === 'true'
    ));
    if (!allowed) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }
    return next();
  };
}

function requireScope(...scopes) {
  const allowed = scopes.map((scope) => String(scope).toLowerCase());
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    const scope = String(req.user.scope || '').toLowerCase();
    if (!allowed.includes(scope)) return res.status(403).json({ error: 'Session is not allowed to access this resource' });
    return next();
  };
}

function requireReadOnlyForScope(scopeName) {
  const restrictedScope = String(scopeName).toLowerCase();
  return (req, res, next) => {
    if (String(req.user?.scope || '').toLowerCase() === restrictedScope && !['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      return res.status(403).json({ error: 'This session has read-only access' });
    }
    return next();
  };
}

function requireMatchingKdsBranch() {
  return (req, res, next) => {
    if (String(req.user?.scope || '').toLowerCase() !== 'kds') return next();
    const requested = req.query?.branch_id ?? req.body?.branch_id;
    if (requested == null || requested === '') return next();
    if (String(requested) !== String(req.user.branch_id)) {
      return res.status(403).json({ error: 'KDS session is restricted to its assigned branch' });
    }
    return next();
  };
}

class PinRateLimiter {
  constructor({ maxAttempts = 5, windowMs = 5 * 60 * 1000 } = {}) {
    this.maxAttempts = maxAttempts;
    this.windowMs = windowMs;
    this.attempts = new Map();
  }

  _prune(key) {
    const entry = this.attempts.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.attempts.delete(key);
      return null;
    }
    return entry;
  }

  isLocked(key) {
    const entry = this._prune(key);
    return Boolean(entry && entry.count >= this.maxAttempts);
  }

  recordFailure(key) {
    const entry = this._prune(key);
    if (!entry) {
      this.attempts.set(key, { count: 1, expiresAt: Date.now() + this.windowMs });
    } else {
      entry.count += 1;
    }
  }

  reset(key) {
    this.attempts.delete(key);
  }
}

module.exports = {
  assertSecureAuthConfiguration,
  resolveTokenSecret,
  signToken,
  verifyToken,
  extractToken,
  requireAuth,
  requireRole,
  requirePermission,
  requireScope,
  requireReadOnlyForScope,
  requireMatchingKdsBranch,
  PinRateLimiter,
};
  const tokenSecret = resolveTokenSecret();
