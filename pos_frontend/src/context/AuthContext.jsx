import React, { createContext, useState, useContext, useEffect } from 'react';
import { clearCashierDraft } from '../utils/draftSession';
import { POS_SESSION_EXPIRED_EVENT } from '../utils/sessionEvents';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
    const [cashier, setCashier] = useState(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        // Check for saved session
        const savedCashier = localStorage.getItem('pos_cashier');
        if (savedCashier) {
            try {
                setCashier(JSON.parse(savedCashier));
            } catch (e) {
                console.error('Failed to parse saved cashier session');
            }
        }
        setIsLoading(false);
    }, []);

    useEffect(() => {
        const handleExpiredSession = () => {
            // Only clear the stale identity. Durable SQLite carts and queued
            // sales intentionally remain untouched for recovery after sign-in.
            setCashier(null);
            localStorage.removeItem('pos_cashier');
            localStorage.removeItem('spos_token');
        };
        window.addEventListener(POS_SESSION_EXPIRED_EVENT, handleExpiredSession);
        return () => window.removeEventListener(POS_SESSION_EXPIRED_EVENT, handleExpiredSession);
    }, []);

    const login = (user) => {
        setCashier(user);
        localStorage.setItem('pos_cashier', JSON.stringify(user));
    };

    const logout = async () => {
        const cashierId = cashier?.id;
        try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
        clearCashierDraft(sessionStorage, cashierId);
        setCashier(null);
        localStorage.removeItem('pos_cashier');
        localStorage.removeItem('spos_token');
        localStorage.removeItem('spos_active_draft_cart');
        localStorage.removeItem('spos_active_draft_discount');
        localStorage.removeItem('spos_active_draft_customer');
    };

    return (
        <AuthContext.Provider value={{ cashier, login, logout, isLoading }}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => useContext(AuthContext);
