import assert from 'node:assert/strict';
import test from 'node:test';

import { resolveApiUrl } from '../src/utils/nativeRuntime.js';

test('web POS keeps same-origin API URLs unchanged', () => {
  assert.equal(resolveApiUrl('/api/orders/create', { nativePlatform: false }), '/api/orders/create');
});

test('native POS sends relative API requests to the live Silingan API', () => {
  assert.equal(
    resolveApiUrl('/api/orders/create', { nativePlatform: true }),
    'https://pos.silingan.online/api/orders/create'
  );
});

test('native POS leaves non-API and already absolute URLs unchanged', () => {
  assert.equal(resolveApiUrl('/assets/logo.png', { nativePlatform: true }), '/assets/logo.png');
  assert.equal(
    resolveApiUrl('https://pos.silingan.online/api/health', { nativePlatform: true }),
    'https://pos.silingan.online/api/health'
  );
});
