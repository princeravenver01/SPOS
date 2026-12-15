import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isSessionEstablishingRequest,
  shouldReportExpiredPosSession,
} from '../src/utils/sessionEvents.js';

test('protected 401 with a cached cashier reports an expired POS session', () => {
  assert.equal(shouldReportExpiredPosSession({
    input: 'https://pos.silingan.online/api/taxes',
    status: 401,
    hasCachedCashier: true,
  }), true);
});

test('login rejection is handled by the login screen and never becomes session expiry', () => {
  assert.equal(isSessionEstablishingRequest('/api/auth/login'), true);
  assert.equal(shouldReportExpiredPosSession({
    input: '/api/auth/login',
    status: 401,
    hasCachedCashier: true,
  }), false);
});

test('offline failures and anonymous unauthorized requests do not expire a POS session', () => {
  assert.equal(shouldReportExpiredPosSession({
    input: '/api/tables',
    status: 503,
    hasCachedCashier: true,
  }), false);
  assert.equal(shouldReportExpiredPosSession({
    input: '/api/tables',
    status: 401,
    hasCachedCashier: false,
  }), false);
});
