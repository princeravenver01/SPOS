export function collectLocalPrintJobs(value) {
  const found = new Map();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.idempotency_key && node.host && node.data_base64) {
      found.set(String(node.idempotency_key), node);
      return;
    }
    for (const child of Object.values(node)) visit(child);
  };
  visit(value);
  return [...found.values()];
}

export function collectLocalConnectionTests(value) {
  const found = new Map();
  const visit = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.connection_test?.host) {
      const target = node.connection_test;
      found.set(`${target.host}:${target.port || 9100}`, target);
    }
    for (const child of Object.values(node)) visit(child);
  };
  visit(value);
  return [...found.values()];
}

export function readPrintAgentConfig(storage = localStorage) {
  return {
    url: (storage.getItem('spos_print_agent_url') || 'http://127.0.0.1:18181').replace(/\/$/, ''),
    token: storage.getItem('spos_print_agent_token') || '',
  };
}

export function writePrintAgentConfig(storage, { url, token }) {
  storage.setItem('spos_print_agent_url', String(url || 'http://127.0.0.1:18181').replace(/\/$/, ''));
  storage.setItem('spos_print_agent_token', String(token || ''));
}

export async function deliverLocalPrintJobs(payload, {
  fetchImpl = fetch,
  storage = localStorage,
} = {}) {
  const jobs = collectLocalPrintJobs(payload);
  const connectionTests = collectLocalConnectionTests(payload);
  if (jobs.length === 0 && connectionTests.length === 0) return { delivered: 0, tested: 0 };
  const { url: agentUrl, token } = readPrintAgentConfig(storage);
  if (!token) throw new Error('Local print agent token is not configured in POS Settings');
  for (const job of jobs) {
    const response = await fetchImpl(`${agentUrl.replace(/\/$/, '')}/print`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Print-Agent-Token': token,
      },
      body: JSON.stringify(job),
    });
    let result = {};
    try { result = await response.json(); } catch {}
    if (!response.ok || !result.success) {
      throw new Error(result.error || `Local print agent failed (${response.status})`);
    }
  }
  for (const target of connectionTests) {
    const response = await fetchImpl(`${agentUrl.replace(/\/$/, '')}/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Print-Agent-Token': token },
      body: JSON.stringify(target),
    });
    let result = {};
    try { result = await response.json(); } catch {}
    if (!response.ok || !result.connected) throw new Error(result.error || result.message || 'Printer is unreachable from the local agent');
  }
  return { delivered: jobs.length, tested: connectionTests.length };
}
