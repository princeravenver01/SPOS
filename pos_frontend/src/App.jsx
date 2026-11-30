import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import PosTerminal from './components/PosTerminal';
import CashierLogin from './components/CashierLogin';
import { AuthProvider, useAuth } from './context/AuthContext';

import LiveTablesView from './components/LiveTablesView';
import InstallAppPrompt from './components/InstallAppPrompt';

class GlobalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, info: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error("GlobalErrorBoundary caught an error:", error, info);
    this.setState({ info });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="fixed inset-0 z-[99999] flex flex-col items-center justify-center bg-[#121212] text-white p-6 select-text overflow-auto">
          <div className="bg-[#1e1e24] border border-red-500/40 rounded-2xl max-w-2xl w-full p-6 shadow-2xl">
            <h1 className="text-xl font-bold text-red-400 mb-2 uppercase tracking-wider">
              An unexpected error occurred
            </h1>
            <p className="text-gray-300 text-sm mb-4">
              The application encountered a problem. You can reload the page or return to the terminal.
            </p>
            <div className="bg-black/50 p-4 rounded-xl border border-white/10 text-red-300 text-xs font-mono whitespace-pre-wrap overflow-auto max-h-48 mb-4">
              {this.state.error?.toString()}
            </div>
            {this.state.info?.componentStack && (
              <details className="text-xs text-gray-400 mb-4">
                <summary className="cursor-pointer hover:text-white py-1">Component Stack Trace</summary>
                <pre className="bg-black/40 p-3 rounded-lg overflow-auto max-h-40 text-[10px] mt-2 whitespace-pre-wrap text-gray-400">
                  {this.state.info.componentStack}
                </pre>
              </details>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => {
                  this.setState({ hasError: false, error: null, info: null });
                  window.location.href = '/';
                }}
                className="flex-1 py-3 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold rounded-xl transition-all uppercase tracking-wider text-xs"
              >
                Reload POS
              </button>
              <button
                onClick={() => {
                  this.setState({ hasError: false, error: null, info: null });
                }}
                className="py-3 px-5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl transition-all uppercase tracking-wider text-xs"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function RequireAuth({ children }) {
    const { cashier, isLoading } = useAuth();
    
    if (isLoading) {
        return <div className="flex h-screen glass-bg items-center justify-center text-white">Loading...</div>;
    }
    
    if (!cashier) {
        return <Navigate to="/login" replace />;
    }
    
    return children;
}

function App() {
  const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;
  const isTicketsDomain = window.location.hostname.startsWith('tickets.') || window.location.hostname.includes('ticket');

  if (isTicketsDomain) {
    return (
      <GlobalErrorBoundary>
        <BrowserRouter basename={routerBasename}>
          <Routes>
            <Route path="/" element={<LiveTablesView />} />
            <Route path="/:branchId" element={<LiveTablesView />} />
            <Route path="/:branchId/live-tables" element={<LiveTablesView />} />
            <Route path="/live-tables" element={<LiveTablesView />} />
            <Route path="/pos/:branchId/live-tables" element={<LiveTablesView />} />
            <Route path="*" element={<LiveTablesView />} />
          </Routes>
        </BrowserRouter>
      </GlobalErrorBoundary>
    );
  }

  return (
    <GlobalErrorBoundary>
      <AuthProvider>
          <BrowserRouter basename={routerBasename}>
            <InstallAppPrompt />
            <Routes>
              <Route path="/login" element={<CashierLogin />} />
              <Route path="/:branchId/login" element={<CashierLogin />} />
              <Route path="/pos/login" element={<CashierLogin />} />
              <Route path="/pos/:branchId/login" element={<CashierLogin />} />
              <Route path="/" element={<RequireAuth><PosTerminal /></RequireAuth>} />
              <Route path="/pos" element={<RequireAuth><PosTerminal /></RequireAuth>} />
              <Route path="/:branchId/live-tables" element={<LiveTablesView />} />
              <Route path="/pos/:branchId/live-tables" element={<LiveTablesView />} />
              <Route path="/live-tables" element={<LiveTablesView />} />
              <Route path="/pos/live-tables" element={<LiveTablesView />} />
            </Routes>
          </BrowserRouter>
      </AuthProvider>
    </GlobalErrorBoundary>
  );
}

export default App;
