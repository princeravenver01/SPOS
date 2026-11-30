import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { prepareCookieApiRequest } from './utils/apiSession.js'
import { deliverLocalPrintJobs } from './utils/printerAgent.js'

const originalFetch = window.fetch.bind(window);
localStorage.removeItem('spos_token');
window.fetch = async (input, init = {}) => {
  const url = typeof input === 'string' ? input : input?.url || '';
  if (url.startsWith('/api') || url.includes('/api/')) {
    const response = await originalFetch(input, prepareCookieApiRequest(url, init));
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
