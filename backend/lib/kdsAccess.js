function isKdsOrderRequestAllowed(method, path) {
  const verb = String(method || '').toUpperCase();
  const routePath = String(path || '');
  if (verb === 'GET' && routePath === '/open') return true;
  return verb === 'POST' && /^\/\d+\/kds-status$/.test(routePath);
}

function enforceKdsOrderAccess(req, res, next) {
  if (String(req.user?.scope || '').toLowerCase() !== 'kds') return next();
  if (isKdsOrderRequestAllowed(req.method, req.path)) return next();
  return res.status(403).json({ error: 'KDS sessions can only view open tickets or update KDS status' });
}

module.exports = { enforceKdsOrderAccess, isKdsOrderRequestAllowed };
