import React, { useState } from 'react';
import { Mail, Lock, Eye, EyeOff } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

export default function AdminLogin() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const navigate = useNavigate();
    const location = useLocation();
    const inactivityNotice = location.state?.reason === 'inactivity' ? 'You have been logged out due to 30 minutes of inactivity.' : '';

    const handleLogin = async (e) => {
        e.preventDefault();
        setIsLoading(true);
        try {
            const res = await fetch('/api/auth/admin-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username: email, password })
            });
            const data = await res.json();
            
            if (data.success) {
                localStorage.setItem('spos_admin', JSON.stringify(data.user));
                localStorage.setItem('spos_admin_last_activity', Date.now().toString());
                
                const user = data.user;
                const isSuperAdmin = user.role === 'Administrator' || user.role === 'Manager' || user.role === 'admin';
                const perms = user.permissions || {};
                const hasPerm = (p) => isSuperAdmin || perms[p] === true || String(perms[p]) === 'true' || String(perms[p]) === '1';

                let defaultRoute = '/admin/dashboard';
                if (!hasPerm('view_dashboard')) {
                    if (hasPerm('view_reports')) defaultRoute = '/admin/reports/sales-summary';
                    else if (hasPerm('manage_inventory')) defaultRoute = '/admin/products';
                    else if (hasPerm('manage_categories')) defaultRoute = '/admin/categories';
                    else if (hasPerm('manage_modifiers')) defaultRoute = '/admin/modifiers';
                    else if (hasPerm('manage_discounts')) defaultRoute = '/admin/discounts';
                    else if (hasPerm('manage_suppliers')) defaultRoute = '/admin/suppliers';
                    else if (hasPerm('manage_purchase_orders')) defaultRoute = '/admin/purchase-orders';
                    else if (hasPerm('manage_customers')) defaultRoute = '/admin/customers';
                    else if (hasPerm('manage_employees')) defaultRoute = '/admin/employees';
                    else if (hasPerm('manage_access_roles')) defaultRoute = '/admin/access-roles';
                    else if (hasPerm('manage_settings')) defaultRoute = '/admin/settings';
                }
                
                navigate(defaultRoute);
            } else {
                setError(data.error);
            }
        } catch (e) {
            setError("Network Error");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full max-w-full bg-[#0e0f12] flex flex-col md:flex-row overflow-x-hidden relative">
            
            {/* Ambient Warm Backlight Glows */}
            <div className="absolute -top-40 -left-40 w-96 h-96 bg-butterscotch/10 rounded-full blur-[140px] pointer-events-none"></div>
            <div className="absolute -bottom-40 left-1/3 w-96 h-96 bg-amber-500/5 rounded-full blur-[160px] pointer-events-none"></div>

            {/* Left Side - Sleek Login Card Form */}
            <div className="w-full md:w-[48%] lg:w-[42%] p-5 sm:p-12 lg:p-20 flex flex-col justify-between relative z-10 min-h-screen border-r border-white/5 bg-[#121316]/95 backdrop-blur-xl">
                
                {/* Brand Header */}
                <div className="flex items-center gap-3.5">
                    <img 
                        src={`${import.meta.env.BASE_URL}silingan-logo.png`} 
                        alt="Silingan Logo" 
                        className="h-12 w-12 object-contain rounded-full shadow-[0_0_20px_rgba(251,189,5,0.25)] border border-white/10" 
                    />
                    <div>
                        <span className="font-extrabold text-xl text-white tracking-wide block font-sans">
                            SILINGAN<span className="text-butterscotch ml-1">GASTRO</span>
                        </span>
                        <span className="text-[10px] tracking-[0.25em] uppercase text-gray-400 font-semibold block">
                            Enterprise Back-Office
                        </span>
                    </div>
                </div>

                {/* Main Form Box */}
                <div className="max-w-md w-full mx-auto my-auto py-8">
                    <div className="mb-8">
                        <span className="inline-block px-3 py-1 rounded-full bg-butterscotch/10 text-butterscotch border border-butterscotch/20 text-[11px] font-bold uppercase tracking-widest mb-3">
                            Management Portal
                        </span>
                        <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
                            Sign In
                        </h2>
                        <p className="text-gray-400 text-sm mt-2">
                            Enter your administrator credentials to access real-time analytics, inventory, and restaurant operations.
                        </p>
                    </div>

                    <form onSubmit={handleLogin} className="space-y-5">
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wider text-gray-300 mb-2">
                                Username / Identifier
                            </label>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-gray-500 group-focus-within:text-butterscotch transition-colors">
                                    <Mail className="h-5 w-5" />
                                </div>
                                <input 
                                    type="text" 
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="block w-full pl-11 pr-4 py-3.5 bg-[#1a1b20] hover:bg-[#202228] focus:bg-[#1a1b20] border border-white/10 focus:border-butterscotch rounded-xl text-white text-sm transition-all focus:outline-none focus:ring-1 focus:ring-butterscotch shadow-inner placeholder-gray-500"
                                    placeholder="Enter username (e.g. admin)"
                                    required
                                />
                            </div>
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-2">
                                <label className="block text-xs font-bold uppercase tracking-wider text-gray-300">
                                    Password or POS PIN
                                </label>
                            </div>
                            <div className="relative group">
                                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-gray-500 group-focus-within:text-butterscotch transition-colors">
                                    <Lock className="h-5 w-5" />
                                </div>
                                <input 
                                    type={showPassword ? "text" : "password"} 
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="block w-full pl-11 pr-12 py-3.5 bg-[#1a1b20] hover:bg-[#202228] focus:bg-[#1a1b20] border border-white/10 focus:border-butterscotch rounded-xl text-white text-sm transition-all focus:outline-none focus:ring-1 focus:ring-butterscotch shadow-inner placeholder-gray-500"
                                    placeholder="Enter your password or 4-digit PIN"
                                    required
                                />
                                <button 
                                    type="button" 
                                    onClick={() => setShowPassword(!showPassword)}
                                    className="absolute inset-y-0 right-0 pr-4 flex items-center text-gray-500 hover:text-white transition-colors cursor-pointer"
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        {inactivityNotice && !error && (
                            <div className="text-amber-400 text-xs font-semibold p-3.5 bg-amber-500/10 rounded-xl border border-amber-500/20 flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0"></span>
                                {inactivityNotice}
                            </div>
                        )}

                        {error && (
                            <div className="text-rose-400 text-xs font-semibold p-3.5 bg-rose-500/10 rounded-xl border border-rose-500/20 flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-rose-400 shrink-0"></span>
                                {error}
                            </div>
                        )}

                        <button 
                            type="submit" 
                            disabled={isLoading}
                            className="w-full h-13 mt-6 bg-gradient-to-r from-butterscotch to-[#f39c12] hover:from-[#e5aa00] hover:to-[#d68910] text-[#1a1300] font-extrabold text-sm tracking-wider uppercase rounded-xl transition-all shadow-[0_4px_25px_rgba(251,189,5,0.3)] hover:shadow-[0_6px_30px_rgba(251,189,5,0.45)] active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center cursor-pointer"
                        >
                            {isLoading ? (
                                <div className="flex items-center gap-2.5">
                                    <div className="w-4 h-4 border-2 border-charcoal border-t-transparent rounded-full animate-spin"></div>
                                    <span>Authenticating...</span>
                                </div>
                            ) : (
                                'Sign In to Dashboard'
                            )}
                        </button>
                    </form>
                </div>
                
                {/* Footer Copyright */}
                <div className="flex items-center justify-between text-xs text-gray-500 border-t border-white/5 pt-4">
                    <span>© 2026 Silingan Gastro POS</span>
                    <span className="flex items-center gap-1.5 text-emerald-400 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                        Server Online
                    </span>
                </div>
            </div>

            {/* Right Side - Custom Silingan Restaurant Interior Photo */}
            <div className="hidden md:block md:w-[52%] lg:w-[58%] relative min-h-screen bg-black overflow-hidden">
                <img 
                    src={`${import.meta.env.BASE_URL}silingan-interior.jpg`} 
                    alt="Silingan Gastro Restaurant Interior" 
                    className="w-full h-full object-cover scale-105 hover:scale-100 transition-transform duration-1000 ease-out"
                />
                
                {/* Gradient darkening overlays for high luxury finish */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0e0f12] via-[#0e0f12]/20 to-transparent"></div>
                <div className="absolute inset-0 bg-gradient-to-r from-[#121316] via-transparent to-transparent"></div>
            </div>
        </div>
    );
}
