export function prepareCookieApiRequest(url, init = {}) {
    if (!(String(url || '').startsWith('/api') || String(url || '').includes('/api/'))) return init;
    const headers = new Headers(init.headers || {});
    headers.delete('Authorization');
    return { ...init, headers, credentials: 'include' };
}
