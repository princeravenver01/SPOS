import { Capacitor } from '@capacitor/core';

export const NATIVE_API_BASE_URL = 'https://pos.silingan.online';

export function resolveApiUrl(
  url,
  {
    nativePlatform = Capacitor.isNativePlatform(),
    apiBaseUrl = NATIVE_API_BASE_URL,
  } = {}
) {
  const value = String(url || '');
  if (!nativePlatform || !value.startsWith('/api')) return value;
  return `${apiBaseUrl.replace(/\/$/, '')}${value}`;
}
