import assert from 'node:assert/strict';
import test from 'node:test';

import { collectLocalConnectionTests, collectLocalPrintJobs, readPrintAgentConfig, writePrintAgentConfig } from '../src/utils/printerAgent.js';

test('local print jobs are collected from single and auto-route responses without duplication', () => {
  const job = { idempotency_key: 'order-1-kitchen', host: '192.168.1.2', port: 9100, data_base64: 'WA==' };
  assert.deepEqual(collectLocalPrintJobs({
    result: { requires_local_agent: true, job },
    results: { kitchen: { job }, counter: { job } },
  }), [job]);
});

test('print agent configuration is stored only on the restaurant device', () => {
  const values = new Map();
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
  };
  writePrintAgentConfig(storage, { url: 'http://127.0.0.1:18181/', token: 'local-agent-secret' });
  assert.deepEqual(readPrintAgentConfig(storage), {
    url: 'http://127.0.0.1:18181',
    token: 'local-agent-secret',
  });
});

test('printer connection tests are routed through the local agent', () => {
  assert.deepEqual(
    collectLocalConnectionTests({ connection_test: { host: '192.168.1.8', port: 9100 } }),
    [{ host: '192.168.1.8', port: 9100 }]
  );
});
