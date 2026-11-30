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

export async function deliverLocalPrintJobs(payload, { fetchImpl = fetch, storage = localStorage } = {}) {
    const jobs = collectLocalPrintJobs(payload);
    const tests = collectLocalConnectionTests(payload);
    if (jobs.length === 0 && tests.length === 0) return { delivered: 0, tested: 0 };
    const agentUrl = storage.getItem('spos_print_agent_url') || 'http://127.0.0.1:18181';
    const token = storage.getItem('spos_print_agent_token');
    if (!token) throw new Error('Local print agent token is not configured in Admin Settings');
    for (const job of jobs) {
        const response = await fetchImpl(`${agentUrl.replace(/\/$/, '')}/print`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Print-Agent-Token': token },
            body: JSON.stringify(job)
        });
        let result = {};
        try { result = await response.json(); } catch {}
        if (!response.ok || !result.success) throw new Error(result.error || `Local print agent failed (${response.status})`);
    }
    for (const target of tests) {
        const response = await fetchImpl(`${agentUrl.replace(/\/$/, '')}/test`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Print-Agent-Token': token },
            body: JSON.stringify(target)
        });
        let result = {};
        try { result = await response.json(); } catch {}
        if (!response.ok || !result.connected) throw new Error(result.error || result.message || 'Printer is unreachable from the local agent');
    }
    return { delivered: jobs.length, tested: tests.length };
}
