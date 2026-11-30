const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');

test('reports.js subtracts refund_amount from net_amount in net_sales queries', () => {
  const reportsSrc = fs.readFileSync(path.join(__dirname, '../routes/reports.js'), 'utf8');
  assert.match(reportsSrc, /SUM\(o\.net_amount\s*-\s*IFNULL\(o\.refund_amount,\s*0\)\)/);
});
