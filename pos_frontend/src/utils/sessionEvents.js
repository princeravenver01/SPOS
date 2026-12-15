export const POS_SESSION_EXPIRED_EVENT = 'silingan_pos_session_expired';
export const POS_SESSION_MESSAGE_KEY = 'silingan_pos_session_message';

const SESSION_ESTABLISHING_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/admin-login',
  '/api/auth/kds-login',
]);

function apiPath(input) {
  const value = typeof input === 'string' ? input : input?.url || '';
  try {
    return new URL(value, 'https://pos.silingan.online').pathname;
  } catch {
    return value.split('?')[0];
  }
}

export function isSessionEstablishingRequest(input) {
  return SESSION_ESTABLISHING_PATHS.has(apiPath(input));
}

export function shouldReportExpiredPosSession({ input, status, hasCachedCashier }) {
  return Number(status) === 401 && Boolean(hasCachedCashier) && !isSessionEstablishingRequest(input);
}

export function reportExpiredPosSession(message = 'Your session expired. Sign in again to reconnect. Local carts and queued sales are safe on this device.') {
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.setItem(POS_SESSION_MESSAGE_KEY, message);
  }
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(POS_SESSION_EXPIRED_EVENT));
  }
}
