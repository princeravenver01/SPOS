const express = require('express');
const router = express.Router();
const pool = require('../db');
const printerService = require('../services/printerService');

// GET all configured printers (supports filtering by pos_device_id and branch_id)
router.get('/', async (req, res) => {
  try {
    const { pos_device_id, branch_id } = req.query;
    let query = `
      SELECT p.*, b.name AS branch_name, d.name AS pos_device_name
      FROM printers p
      LEFT JOIN branches b ON p.branch_id = b.id
      LEFT JOIN pos_devices d ON p.pos_device_id = d.id
    `;
    let conditions = [];
    let params = [];

    if (pos_device_id) {
      conditions.push('p.pos_device_id = ?');
      params.push(pos_device_id);
    }
    if (branch_id) {
      conditions.push('p.branch_id = ?');
      params.push(branch_id);
    }

    if (conditions.length > 0) {
      query += ' WHERE ' + conditions.join(' AND ');
    }
    query += ' ORDER BY p.type ASC, p.name ASC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    console.error('Failed to get printers:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST or update printer configuration
router.post('/', async (req, res) => {
  try {
    const { id, name, type, ip_address, port, paper_width, pos_device_id, branch_id, is_active, auto_print, connection_type } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Printer name is required' });
    }

    const printerType = type === 'kitchen' ? 'kitchen' : 'counter';
    const printerPort = parseInt(port, 10) || 9100;
    const paperWidth = paper_width === '80mm' ? '80mm' : '58mm';
    const activeVal = is_active !== undefined ? (is_active ? 1 : 0) : 1;
    const autoVal = auto_print !== undefined ? (auto_print ? 1 : 0) : 1;
    const posDeviceVal = pos_device_id ? parseInt(pos_device_id, 10) : null;
    const branchVal = branch_id ? parseInt(branch_id, 10) : null; // Fallback or extra context if needed
    const connType = ['network', 'bluetooth', 'usb'].includes(connection_type) ? connection_type : 'network';

    if (id) {
      // Update existing
      await pool.query(
        `UPDATE printers SET 
         name = ?, type = ?, ip_address = ?, port = ?, paper_width = ?, pos_device_id = ?, branch_id = ?, is_active = ?, auto_print = ?, connection_type = ?
         WHERE id = ?`,
        [name, printerType, (ip_address||'').trim(), printerPort, paperWidth, posDeviceVal, branchVal, activeVal, autoVal, connType, id]
      );
      res.json({ success: true, message: 'Printer configuration updated' });
    } else {
      // Create new
      const [result] = await pool.query(
        `INSERT INTO printers (name, type, ip_address, port, paper_width, pos_device_id, branch_id, is_active, auto_print, connection_type)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [name, printerType, (ip_address||'').trim(), printerPort, paperWidth, posDeviceVal, branchVal, activeVal, autoVal, connType]
      );
      res.status(201).json({ success: true, id: result.insertId, message: 'Printer added successfully' });
    }
  } catch (err) {
    console.error('Failed to save printer:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE printer
router.delete('/:id', async (req, res) => {
  try {
    const id = req.params.id;
    await pool.query('DELETE FROM printers WHERE id = ?', [id]);
    res.json({ success: true, message: 'Printer deleted successfully' });
  } catch (err) {
    console.error('Failed to delete printer:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// Test connection to printer IP
router.post('/test-connection', async (req, res) => {
  try {
    const { ip_address, port } = req.body;
    if (!ip_address) {
      return res.status(400).json({ error: 'IP address is required' });
    }
    if (printerService.shouldUseLocalPrintAgent()) {
      const target = printerService.decodeAndValidatePrinterAddress(`${ip_address.trim()}:${port || 9100}`);
      if (!target.valid) return res.status(400).json({ connected: false, message: target.error });
      return res.json({ connected: true, requires_local_agent: true, connection_test: { host: target.host, port: target.port } });
    }
    const result = await printerService.testPrinterConnection(ip_address.trim(), port || 9100);
    res.json(result);
  } catch (err) {
    res.status(500).json({ connected: false, message: err.message });
  }
});

// Print test receipt
router.post('/test-print', async (req, res) => {
  try {
    const { ip_address, port, type, paper_width } = req.body;
    if (!ip_address) {
      return res.status(400).json({ error: 'IP address is required' });
    }

    const cols = (paper_width === '80mm') ? 42 : 32;
    let rawBuffer;

    if (type === 'kitchen') {
      rawBuffer = printerService.buildKitchenTicket({
        ticket_name: 'TEST KITCHEN ORDER',
        table_name: 'Table 1',
        dining_option_name: 'Dine In',
        cashier_name: 'Admin Test',
        items: [
          { name: 'Chicken Inasal', quantity: 2, comment: 'Spicy / extra sauce' },
          { name: 'Garlic Rice', quantity: 2 },
          { name: 'Iced Tea Pitcher', quantity: 1 }
        ]
      }, cols);
    } else {
      rawBuffer = printerService.buildCounterReceipt({
        store_name: 'SILINGAN GASTRO',
        header_text: 'Test Print Configuration',
        branch_address: 'Local Server Test',
        branch_phone: '0917-000-0000',
        receipt_number: `TEST-${Date.now().toString().slice(-4)}`,
        cashier_name: 'Admin Test',
        customer_name: 'Walk-in Guest',
        dining_option: 'Dine In',
        items: [
          { name: 'Chicken Inasal', price: 180, quantity: 2 },
          { name: 'Garlic Rice', price: 35, quantity: 2 },
          { name: 'Iced Tea Pitcher', price: 120, quantity: 1 }
        ],
        subtotal: 550.00,
        tax_amount: 0,
        total_amount: 550.00,
        payments: [{ method: 'Cash', amount: 600.00 }],
        change_due: 50.00,
        footer_text: 'Printer configured & verified!\\nStatic IP connection saved.'
      }, cols);
    }

    const printResult = await printerService.sendToPrinter(ip_address.trim(), port || 9100, rawBuffer);
    res.json(printResult);
  } catch (err) {
    console.error('Test print failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Print Kitchen Ticket for an Order
router.post('/print-kitchen', async (req, res) => {
  try {
    const { order, branch_id, pos_device_id, printer_id } = req.body;
    if (!order) {
      return res.status(400).json({ error: 'Order details required' });
    }

    let kitchenPrinter = null;
    if (printer_id) {
      const [specific] = await pool.query('SELECT * FROM printers WHERE id = ?', [printer_id]);
      if (specific.length > 0) {
        kitchenPrinter = specific[0];
      }
    }

    if (!kitchenPrinter) {
      let query = "SELECT * FROM printers WHERE type = 'kitchen' AND is_active = 1";
      let params = [];
      if (pos_device_id) {
        query += " AND pos_device_id = ? ORDER BY id DESC LIMIT 1";
        params.push(pos_device_id);
      } else if (branch_id) {
        query += " AND (branch_id = ? OR branch_id IS NULL) ORDER BY branch_id DESC LIMIT 1";
        params.push(branch_id);
      } else {
        query += " LIMIT 1";
      }

      const [printers] = await pool.query(query, params);
      if (printers.length === 0) {
        // Fallback: any active printer
        const [anyPrinters] = await pool.query("SELECT * FROM printers WHERE is_active = 1 LIMIT 1");
        if (anyPrinters.length > 0) {
          kitchenPrinter = anyPrinters[0];
        } else {
          return res.status(404).json({ error: 'No active Kitchen Printer configured' });
        }
      } else {
        kitchenPrinter = printers[0];
      }
    }

    if (!kitchenPrinter) {
      return res.status(404).json({ error: 'No active Kitchen Printer configured for this POS' });
    }

    const cols = (kitchenPrinter.paper_width === '80mm') ? 42 : 32;
    const rawBuffer = printerService.buildKitchenTicket(order, cols);

    const result = await printerService.sendToPrinter(kitchenPrinter.ip_address, kitchenPrinter.port, rawBuffer);
    res.json({ success: true, printer: kitchenPrinter.name, result });
  } catch (err) {
    console.error('Kitchen print failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Resolve the POS device name for a receipt (explicit device, else the order's device)
async function fillDeviceName(receipt, posDeviceId) {
  if (!receipt || receipt.pos_device_name) return;
  try {
    let deviceId = posDeviceId;
    if (!deviceId && (receipt.orderId || receipt.id)) {
      const [o] = await pool.query('SELECT pos_device_id FROM orders WHERE id = ?', [receipt.orderId || receipt.id]);
      if (o.length > 0) deviceId = o[0].pos_device_id;
    }
    if (deviceId) {
      const [d] = await pool.query('SELECT name FROM pos_devices WHERE id = ?', [deviceId]);
      if (d.length > 0) receipt.pos_device_name = d[0].name;
    }
  } catch (e) {
    console.error('Failed to resolve POS device name:', e.message);
  }
}

// Print Counter Receipt for an Order
router.post('/print-receipt', async (req, res) => {
  try {
    const { receipt, branch_id, pos_device_id, printer_id } = req.body;
    if (!receipt) {
      return res.status(400).json({ error: 'Receipt details required' });
    }

    // Attempt to fetch receipt settings
    let storeName = receipt.store_name || '123 MAIN STREET';
    let headerText = receipt.header_text || '';
    let footerText = receipt.footer_text || '';
    let branchAddress = receipt.branch_address || '';

    if (branch_id) {
      const [settings] = await pool.query('SELECT store_name, header_text, footer_text FROM receipt_settings WHERE branch_id = ? LIMIT 1', [branch_id]);
      if (settings.length > 0) {
        storeName = settings[0].store_name || storeName;
        headerText = settings[0].header_text || headerText;
        footerText = settings[0].footer_text || footerText;
      }
      
      const [branch] = await pool.query('SELECT name, address FROM branches WHERE id = ? LIMIT 1', [branch_id]);
      if (branch.length > 0) {
        storeName = branch[0].name || storeName;
        branchAddress = branch[0].address || branchAddress;
      }
    }
    
    receipt.store_name = storeName;
    receipt.header_text = headerText;
    receipt.footer_text = footerText;
    receipt.branch_address = branchAddress;
    await fillDeviceName(receipt, pos_device_id);

    let query = "SELECT * FROM printers WHERE 1=1";
    let params = [];

    if (printer_id) {
      query += " AND id = ? LIMIT 1";
      params.push(printer_id);
    } else {
      query += " AND type = 'counter' AND is_active = 1";
      if (pos_device_id) {
        query += " AND pos_device_id = ? ORDER BY id DESC LIMIT 1";
        params.push(pos_device_id);
      } else if (branch_id) {
        query += " AND (branch_id = ? OR branch_id IS NULL) ORDER BY branch_id DESC LIMIT 1";
        params.push(branch_id);
      } else {
        query += " LIMIT 1";
      }
    }

    const [printers] = await pool.query(query, params);
    if (printers.length === 0) {
      return res.status(404).json({ error: 'Printer not found or inactive' });
    }

    const counterPrinter = printers[0];
    const cols = (counterPrinter.paper_width === '80mm') ? 42 : 32;
    const rawBuffer = printerService.buildCounterReceipt(receipt, cols);

    const result = await printerService.sendToPrinter(counterPrinter.ip_address, counterPrinter.port, rawBuffer);
    res.json({ success: true, printer: counterPrinter.name, result });
  } catch (err) {
    console.error('Counter receipt print failed:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Intelligent Auto-Route for saved tickets & checkouts
router.post('/auto-route', async (req, res) => {
  try {
    const { branch_id, pos_device_id, order, receipt, is_saved_ticket } = req.body;
    await fillDeviceName(receipt, pos_device_id);

    let query = "SELECT * FROM printers WHERE is_active = 1";
    let params = [];
    if (pos_device_id) {
      query += " AND pos_device_id = ?";
      params.push(pos_device_id);
    } else if (branch_id) {
      // Fallback
      query += " AND (branch_id = ? OR branch_id IS NULL)";
      params.push(branch_id);
    }
    query += " ORDER BY id DESC";

    const [printers] = await pool.query(query, params);
    
    const kitchenPrinter = printers.find(p => p.type === 'kitchen');
    const counterPrinter = printers.find(p => p.type === 'counter');

    const results = {
      kitchen: { status: 'skipped', message: 'No kitchen printer' },
      counter: { status: 'skipped', message: 'No counter printer' }
    };

    if (kitchenPrinter && counterPrinter) {
      if (order) {
        try {
          const cols = (kitchenPrinter.paper_width === '80mm') ? 42 : 32;
          // Add header indicating Kitchen Copy
          order.header_text = (order.header_text || '') + '\\n*** KITCHEN COPY ***';
          const kBuf = printerService.buildKitchenTicket(order, cols);
          const delivery = await printerService.sendToPrinter(kitchenPrinter.ip_address, kitchenPrinter.port, kBuf);
          results.kitchen = { status: 'printed', printer: kitchenPrinter.name, ip: kitchenPrinter.ip_address, delivery };
        } catch (e) {
          results.kitchen = { status: 'error', error: e.message };
        }
      }

      if (receipt) {
        try {
          const cols = (counterPrinter.paper_width === '80mm') ? 42 : 32;
          // Add header indicating Counter Copy
          receipt.header_text = (receipt.header_text || '') + '\\n*** COUNTER COPY ***';
          const cBuf = printerService.buildCounterReceipt(receipt, cols);
          const delivery = await printerService.sendToPrinter(counterPrinter.ip_address, counterPrinter.port, cBuf);
          results.counter = { status: 'printed', printer: counterPrinter.name, ip: counterPrinter.ip_address, delivery };
        } catch (e) {
          results.counter = { status: 'error', error: e.message };
        }
      }
    } 
    else if (!kitchenPrinter && counterPrinter) {
      const cols = (counterPrinter.paper_width === '80mm') ? 42 : 32;
      if (receipt) {
        try {
          receipt.header_text = (receipt.header_text || '') + '\\n*** COUNTER COPY ***';
          const cBuf = printerService.buildCounterReceipt(receipt, cols);
          const delivery = await printerService.sendToPrinter(counterPrinter.ip_address, counterPrinter.port, cBuf);
          results.counter = { status: 'printed', printer: counterPrinter.name, ip: counterPrinter.ip_address, delivery };
        } catch (e) {
          results.counter = { status: 'error', error: e.message };
        }
      }
      if (order) {
        try {
          order.header_text = (order.header_text || '') + '\\n*** KITCHEN COPY ***';
          const kBuf = printerService.buildKitchenTicket(order, cols);
          const delivery = await printerService.sendToPrinter(counterPrinter.ip_address, counterPrinter.port, kBuf);
          results.kitchen = { status: 'printed_on_counter', printer: counterPrinter.name, ip: counterPrinter.ip_address, delivery };
        } catch (e) {
          results.kitchen = { status: 'error', error: e.message };
        }
      }
    } 
    else if (kitchenPrinter && !counterPrinter) {
      const cols = (kitchenPrinter.paper_width === '80mm') ? 42 : 32;
      if (order) {
        try {
          order.header_text = (order.header_text || '') + '\\n*** KITCHEN COPY ***';
          const kBuf = printerService.buildKitchenTicket(order, cols);
          const delivery = await printerService.sendToPrinter(kitchenPrinter.ip_address, kitchenPrinter.port, kBuf);
          results.kitchen = { status: 'printed', printer: kitchenPrinter.name, ip: kitchenPrinter.ip_address, delivery };
        } catch (e) {
          results.kitchen = { status: 'error', error: e.message };
        }
      }
      if (receipt) {
        try {
          receipt.header_text = (receipt.header_text || '') + '\\n*** COUNTER COPY ***';
          const cBuf = printerService.buildCounterReceipt(receipt, cols);
          const delivery = await printerService.sendToPrinter(kitchenPrinter.ip_address, kitchenPrinter.port, cBuf);
          results.counter = { status: 'printed_on_kitchen', printer: kitchenPrinter.name, ip: kitchenPrinter.ip_address, delivery };
        } catch (e) {
          results.counter = { status: 'error', error: e.message };
        }
      }
    } else {
      // Neither exists
      return res.status(404).json({ success: false, error: 'No printers detected for this POS device. Please configure printers in Admin Settings.' });
    }

    res.json({ success: true, results });
  } catch (err) {
    console.error('Auto-route print error:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

module.exports = router;
