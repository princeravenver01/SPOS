const express = require('express');
const cors = require('cors');
const fs = require('fs');
require('dotenv').config();

const authRoutes = require('./routes/auth');
const shiftsRoutes = require('./routes/shifts');
const orderRoutes = require('./routes/orders');
const menuRoutes = require('./routes/menu'); // Legacy, can remove later
const settingsRoutes = require('./routes/settings');
const customersRoutes = require('./routes/customers');
const employeesRoutes = require('./routes/employees');
const categoriesRoutes = require('./routes/categories');
const modifiersRoutes = require('./routes/modifiers');
const discountsRoutes = require('./routes/discounts');
const productsRoutes = require('./routes/products');
const areasRoutes = require('./routes/areas');
const branchesRoutes = require('./routes/branches');
const receiptsRoutes = require('./routes/receipts');
const tablesRoutes = require('./routes/tables');
const taxesRoutes = require('./routes/taxes');
const paymentsRoutes = require('./routes/payments');
const diningOptionsRoutes = require('./routes/dining_options');
const posDevicesRoutes = require('./routes/pos_devices');
const accessRolesRoutes = require('./routes/access_roles');
const suppliersRoutes = require('./routes/suppliers');
const purchaseOrdersRoutes = require('./routes/purchase_orders');
const transferOrdersRoutes = require('./routes/transfer_orders');
const stockAdjustmentsRoutes = require('./routes/stock_adjustments');
const inventoryCountsRoutes = require('./routes/inventory_counts');
const productionsRoutes = require('./routes/productions');
const inventoryHistoryRoutes = require('./routes/inventory_history');
const inventoryValuationRoutes = require('./routes/inventory_valuation');
const reportsRoutes = require('./routes/reports');
const dashboardRoutes = require('./routes/dashboard');
const posPagesRoutes = require('./routes/pos_pages');
const reservationsRoutes = require('./routes/reservations');
const path = require('path');
const { initDailyReportScheduler } = require('./services/notificationService');

const app = express();

const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map(origin => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  'http://localhost:5173', // POS frontend port
  'http://localhost:5174', // Admin frontend port
  'https://dashboard.silingangastro.com',
  ...configuredOrigins
]);

function isPrivateFrontendOrigin(origin) {
  try {
    const url = new URL(origin);
    const isFrontendPort = url.port === '5173' || url.port === '5174';
    const isPrivateHost =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      /^10(?:\.\d{1,3}){3}$/.test(url.hostname) ||
      /^192\.168(?:\.\d{1,3}){2}$/.test(url.hostname) ||
      /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(url.hostname);

    return url.protocol === 'http:' && isFrontendPort && isPrivateHost;
  } catch {
    return false;
  }
}

app.use(cors({
  origin: function(origin, callback){
    if(!origin || allowedOrigins.has(origin) || isPrivateFrontendOrigin(origin)){
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  }
}));

app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

const { requireAuth, requirePermission, requireScope, requireReadOnlyForScope, requireMatchingKdsBranch, assertSecureAuthConfiguration } = require('./lib/authMiddleware');

assertSecureAuthConfiguration();
const posOrAdmin = requireScope('pos', 'admin');
const posAdminOrKds = requireScope('pos', 'admin', 'kds');
const readOnlyKds = requireReadOnlyForScope('kds');
const matchingKdsBranch = requireMatchingKdsBranch();

app.use('/api/auth', authRoutes);
app.use('/api/shifts', requireAuth, posOrAdmin, shiftsRoutes);
app.use('/api/orders', requireAuth, posAdminOrKds, matchingKdsBranch, orderRoutes);
app.use('/api/menu', requireAuth, posOrAdmin, menuRoutes); // Legacy

app.use('/api/settings', requireAuth, posOrAdmin, settingsRoutes);
app.use('/api/customers', requireAuth, posAdminOrKds, matchingKdsBranch, readOnlyKds, customersRoutes);
app.use('/api/employees', requireAuth, requirePermission('manage_employees'), employeesRoutes);
app.use('/api/categories', requireAuth, posOrAdmin, categoriesRoutes);
app.use('/api/modifiers', requireAuth, posOrAdmin, modifiersRoutes);
app.use('/api/discounts', requireAuth, posOrAdmin, discountsRoutes);
app.use('/api/products', requireAuth, posOrAdmin, productsRoutes);
app.use('/api/areas', requireAuth, posAdminOrKds, matchingKdsBranch, readOnlyKds, areasRoutes);
app.use('/api/tables', requireAuth, posAdminOrKds, matchingKdsBranch, readOnlyKds, tablesRoutes);
app.use('/api/branches', requireAuth, posAdminOrKds, matchingKdsBranch, readOnlyKds, branchesRoutes);
app.use('/api/receipts', requireAuth, posOrAdmin, receiptsRoutes);
app.use('/api/taxes', requireAuth, posOrAdmin, taxesRoutes);
app.use('/api/payments', requireAuth, posOrAdmin, paymentsRoutes);
app.use('/api/dining-options', requireAuth, posOrAdmin, diningOptionsRoutes);
app.use('/api/pos-devices', requireAuth, posOrAdmin, posDevicesRoutes);
app.use('/api/access-roles', requireAuth, requirePermission('manage_access_roles'), accessRolesRoutes);
app.use('/api/suppliers', requireAuth, requirePermission('manage_suppliers'), suppliersRoutes);
app.use('/api/purchase-orders', requireAuth, requirePermission('manage_purchase_orders'), purchaseOrdersRoutes);
app.use('/api/transfer-orders', requireAuth, requirePermission('manage_inventory'), transferOrdersRoutes);
app.use('/api/stock-adjustments', requireAuth, requirePermission('manage_inventory'), stockAdjustmentsRoutes);
app.use('/api/inventory-counts', requireAuth, requirePermission('manage_inventory'), inventoryCountsRoutes);
app.use('/api/productions', requireAuth, requirePermission('manage_inventory'), productionsRoutes);
app.use('/api/inventory-history', requireAuth, requirePermission('manage_inventory'), inventoryHistoryRoutes);
app.use('/api/inventory-valuation', requireAuth, requirePermission('manage_inventory'), inventoryValuationRoutes);
app.use('/api/reports', requireAuth, requirePermission('view_reports'), reportsRoutes);
app.use('/api/dashboard', requireAuth, requirePermission('view_dashboard'), dashboardRoutes);
app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), timestamp: new Date().toISOString() });
});

app.use('/api/pos_pages', requireAuth, posOrAdmin, posPagesRoutes);
app.use('/api/reservations', requireAuth, posAdminOrKds, matchingKdsBranch, readOnlyKds, reservationsRoutes);
app.use('/api/printers', requireAuth, posOrAdmin, require('./routes/printers'));

app.use((err, req, res, next) => {
  console.error(`[${new Date().toISOString()}] Unhandled route error on ${req.method} ${req.originalUrl}:`, err);
  if (res.headersSent) return next(err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

process.on('uncaughtException', (err) => {
  console.error(`[${new Date().toISOString()}] [FATAL] uncaughtException:`, err);
});

process.on('unhandledRejection', (reason) => {
  console.error(`[${new Date().toISOString()}] [FATAL] unhandledRejection:`, reason);
});

function startServer(port = process.env.PORT || 5000) {
  const useSocket = process.env.USE_SOCKET === 'true';
  const socketPath = process.env.SOCKET_PATH;

  if (useSocket && !socketPath) {
    throw new Error('SOCKET_PATH is required when USE_SOCKET=true');
  }

  if (useSocket && process.platform !== 'win32' && fs.existsSync(socketPath)) {
    fs.unlinkSync(socketPath);
  }

  const onListening = () => {
    if (useSocket && process.platform !== 'win32') {
      fs.chmodSync(socketPath, 0o775);
    }
    console.log(useSocket ? `Server running on socket ${socketPath}` : `Server running on port ${port}`);
    initDailyReportScheduler();
  };

  return useSocket
    ? app.listen(socketPath, onListening)
    : app.listen(port, '0.0.0.0', onListening);
}

if (require.main === module) startServer();

module.exports = { app, startServer };
