const net = require('net');

function isPrivatePrinterHost(host) {
  const value = String(host || '').trim().toLowerCase();
  if (value === 'localhost' || value.endsWith('.local')) return true;
  const parts = value.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 || parts[0] === 127 ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

function validatePrintJob(job) {
  if (!job?.idempotency_key) return { valid: false, error: 'idempotency_key is required' };
  if (!isPrivatePrinterHost(job.host)) return { valid: false, error: 'Printer host must be on the local private network' };
  const port = Number(job.port || 9100);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return { valid: false, error: 'Invalid printer port' };
  if (!job.data_base64 || !Buffer.from(String(job.data_base64), 'base64').length) return { valid: false, error: 'Print data is required' };
  return { valid: true, job: { ...job, port } };
}

function validatePrinterTarget(target) {
  if (!isPrivatePrinterHost(target?.host)) return { valid: false, error: 'Printer host must be on the local private network' };
  const port = Number(target?.port || 9100);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return { valid: false, error: 'Invalid printer port' };
  return { valid: true, target: { host: target.host, port } };
}

function testPrinterTarget(target, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const socket = net.createConnection(target);
    let settled = false;
    const finish = (connected, message) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ connected, message });
    };
    socket.setTimeout(timeoutMs, () => finish(false, 'Printer connection timed out'));
    socket.on('error', (error) => finish(false, error.message));
    socket.on('connect', () => finish(true, 'Printer is reachable'));
  });
}

class IdempotencyStore {
  constructor(ttlMs = 10 * 60 * 1000) {
    this.ttlMs = ttlMs;
    this.entries = new Map();
  }
  has(key) {
    const expiresAt = this.entries.get(String(key));
    if (!expiresAt) return false;
    if (Date.now() >= expiresAt) {
      this.entries.delete(String(key));
      return false;
    }
    return true;
  }
  record(key) {
    this.entries.set(String(key), Date.now() + this.ttlMs);
  }
}

function sendRawPrintJob(job, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host: job.host, port: job.port });
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (error) reject(error); else resolve();
    };
    socket.setTimeout(timeoutMs, () => finish(new Error('Printer connection timed out')));
    socket.on('error', finish);
    socket.on('connect', () => {
      socket.end(Buffer.from(job.data_base64, 'base64'), () => finish());
    });
  });
}

module.exports = { IdempotencyStore, isPrivatePrinterHost, sendRawPrintJob, testPrinterTarget, validatePrintJob, validatePrinterTarget };
