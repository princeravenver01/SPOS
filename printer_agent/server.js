const http = require('http');
const crypto = require('crypto');
const { IdempotencyStore, sendRawPrintJob, testPrinterTarget, validatePrintJob, validatePrinterTarget } = require('./lib/agentCore');

const port = Number(process.env.SPOS_PRINT_AGENT_PORT || 18181);
const token = String(process.env.SPOS_PRINT_AGENT_TOKEN || '');
if (token.length < 16) {
  throw new Error('SPOS_PRINT_AGENT_TOKEN must be set to at least 16 characters');
}
const store = new IdempotencyStore();

function corsHeaders(origin) {
  const allowed = /^https:\/\/(?:pos|admin)\.silingan\.online$/i.test(origin || '') || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i.test(origin || '');
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'null',
    'Access-Control-Allow-Headers': 'Content-Type, X-Print-Agent-Token',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Private-Network': 'true',
    'Vary': 'Origin',
  };
}

function json(res, status, body, origin) {
  res.writeHead(status, { 'Content-Type': 'application/json', ...corsHeaders(origin) });
  res.end(JSON.stringify(body));
}

function tokenMatches(candidate) {
  const supplied = Buffer.from(String(candidate || ''));
  const expected = Buffer.from(token);
  return supplied.length === expected.length && crypto.timingSafeEqual(supplied, expected);
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin || '';
  if (req.method === 'OPTIONS') return json(res, 204, {}, origin);
  if (req.method === 'GET' && req.url === '/health') return json(res, 200, { ok: true }, origin);
  if (req.method !== 'POST' || !['/print', '/test'].includes(req.url)) return json(res, 404, { error: 'Not found' }, origin);
  if (!tokenMatches(req.headers['x-print-agent-token'])) return json(res, 401, { error: 'Invalid print agent token' }, origin);

  let body = '';
  req.on('data', (chunk) => {
    body += chunk;
    if (body.length > 2_000_000) req.destroy();
  });
  req.on('end', async () => {
    try {
      if (req.url === '/test') {
        const validation = validatePrinterTarget(JSON.parse(body || '{}'));
        if (!validation.valid) return json(res, 400, { connected: false, error: validation.error }, origin);
        const result = await testPrinterTarget(validation.target);
        return json(res, result.connected ? 200 : 502, result, origin);
      }
      const validation = validatePrintJob(JSON.parse(body || '{}'));
      if (!validation.valid) return json(res, 400, { error: validation.error }, origin);
      const job = validation.job;
      if (store.has(job.idempotency_key)) return json(res, 200, { success: true, duplicate: true }, origin);
      await sendRawPrintJob(job);
      store.record(job.idempotency_key);
      return json(res, 200, { success: true }, origin);
    } catch (error) {
      return json(res, 502, { error: error.message || 'Printer failed' }, origin);
    }
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`SPOS printer agent listening on http://127.0.0.1:${port}`);
});
