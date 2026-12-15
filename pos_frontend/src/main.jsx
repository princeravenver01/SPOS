import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { prepareCookieApiRequest } from './utils/apiData.js'
import { deliverLocalPrintJobs } from './utils/printerAgent.js'
import { resolveApiUrl } from './utils/nativeRuntime.js'
import { fetchApiWithOfflineCache } from './utils/offlineApiCache.js'
import { getOfflineStore } from './storage/offlineStore.js'
import {
  isSessionEstablishingRequest,
  reportExpiredPosSession,
  shouldReportExpiredPosSession,
} from './utils/sessionEvents.js'

const originalFetch = window.fetch.bind(window);
let sessionExpiryReported = false;
localStorage.removeItem('spos_token');
getOfflineStore()
  .then((store) => store.initialize?.())
  .catch((error) => console.error('Offline storage initialization failed', error));
window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (url.startsWith('/api') || url.includes('/api/')) {
    const resolvedUrl = resolveApiUrl(url);
    const resolvedInput = typeof input === 'string' && resolvedUrl !== url ? resolvedUrl : input;
    const response = await fetchApiWithOfflineCache(
      resolvedInput,
      prepareCookieApiRequest(resolvedUrl, init),
      { fetchImpl: originalFetch }
    );
    if (response.ok && isSessionEstablishingRequest(resolvedUrl)) {
      sessionExpiryReported = false;
    } else if (!sessionExpiryReported && shouldReportExpiredPosSession({
      input: resolvedUrl,
      status: response.status,
      hasCachedCashier: Boolean(localStorage.getItem('pos_cashier')),
    })) {
      sessionExpiryReported = true;
      reportExpiredPosSession();
    }
    if (url.includes('/api/printers/') && response.ok) {
      try {
        const payload = await response.clone().json();
        await deliverLocalPrintJobs(payload);
      } catch (error) {
        return new Response(JSON.stringify({ success: false, error: error.message || 'Local printer agent failed' }), {
          status: 502,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }
    return response;
  }
  return originalFetch(input, init);
};

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
