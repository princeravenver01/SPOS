const assert = require('node:assert/strict');
const test = require('node:test');

const { decodeAndValidatePrinterAddress, buildTableMoveNotice, createLocalPrintJob, shouldUseLocalPrintAgent } = require('../services/printerService');

test('decodeAndValidatePrinterAddress rejects scrambled base64 hosts and accepts valid LAN IP:port', () => {
  const bad = decodeAndValidatePrinterAddress('A6QsTlTwbZRyW7zJ0Uw49g==:9100');
  assert.equal(bad.valid, false);
  assert.match(bad.error, /scrambled|invalid/i);

  const good = decodeAndValidatePrinterAddress('192.168.1.19:9100');
  assert.equal(good.valid, true);
  assert.equal(good.host, '192.168.1.19');
  assert.equal(good.port, 9100);
});

test('buildTableMoveNotice emits a move notice instead of a full duplicate order', () => {
  const notice = buildTableMoveNotice({ ticketName: 'ST-05', fromTable: 'A2', toTable: 'A1' });
  assert.match(notice, /TABLE MOVE NOTICE/);
  assert.match(notice, /ST-05/);
  assert.match(notice, /From:\s+A2/);
  assert.match(notice, /To:\s+A1/);
});

test('production printing is handed to the restaurant-side agent with an idempotency key', () => {
  assert.equal(shouldUseLocalPrintAgent({ NODE_ENV: 'production' }), true);
  const job = createLocalPrintJob('192.168.1.19', 9100, 'PRINT ME', 'order-55-kitchen');
  assert.equal(job.host, '192.168.1.19');
  assert.equal(job.port, 9100);
  assert.equal(job.idempotency_key, 'order-55-kitchen');
  assert.equal(Buffer.from(job.data_base64, 'base64').toString('binary'), 'PRINT ME');
});
