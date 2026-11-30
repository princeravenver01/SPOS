import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Bell, AlertTriangle, Play, Square, TrendingUp, CheckCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const READ_KEY = 'spos_admin_read_notifications';
const POLL_MS = 30000;

const typeStyle = {
    low_stock: { icon: AlertTriangle, color: 'text-red-400 bg-red-500/10' },
    shift_open: { icon: Play, color: 'text-emerald-400 bg-emerald-500/10' },
    shift_closed: { icon: Square, color: 'text-amber-400 bg-amber-500/10' },
    sales: { icon: TrendingUp, color: 'text-sky-400 bg-sky-500/10' }
};

const timeAgo = (d) => {
    if (!d) return '';
    const diff = Math.max(0, Date.now() - new Date(d).getTime());
    const m = Math.floor(diff / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    const h = Math.floor(m / 60);
    if (h < 24) return `${h}h ago`;
    return `${Math.floor(h / 24)}d ago`;
};

export default function NotificationBell() {
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState([]);
    const [readIds, setReadIds] = useState(() => {
        try { return JSON.parse(localStorage.getItem(READ_KEY) || '[]'); } catch { return []; }
    });
    const ref = useRef(null);
    const navigate = useNavigate();

    const load = useCallback(async () => {
        try {
            const res = await fetch('/api/reports/notifications');
            if (!res.ok) return;
            const data = await res.json();
            if (data.success) setItems(data.notifications || []);
        } catch (e) {
            console.error('Failed to load notifications', e);
        }
    }, []);

    useEffect(() => {
        load();
        const t = setInterval(load, POLL_MS);
        return () => clearInterval(t);
    }, [load]);

    useEffect(() => {
        const onClick = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
        document.addEventListener('mousedown', onClick);
        return () => document.removeEventListener('mousedown', onClick);
    }, []);

    const persist = (ids) => {
        setReadIds(ids);
        localStorage.setItem(READ_KEY, JSON.stringify(ids.slice(-300)));
    };

    const unread = items.filter(n => !readIds.includes(n.id));

    const markAllRead = () => persist([...new Set([...readIds, ...items.map(n => n.id)])]);

    const handleClick = (n) => {
        if (!readIds.includes(n.id)) persist([...readIds, n.id]);
        setOpen(false);
        if (n.link) navigate(n.link);
    };

    return (
        <div className="relative" ref={ref}>
            <button
                id="admin-notification-bell"
                onClick={() => { setOpen(o => !o); if (!open) load(); }}
                className="text-gray-400 hover:text-butterscotch transition-all duration-300 relative"
                title="Notifications"
            >
                <Bell size={20} />
                {unread.length > 0 && (
                    <span className="absolute -top-2 -right-2 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center animate-pulse-slow">
                        {unread.length > 9 ? '9+' : unread.length}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 mt-4 w-96 bg-charcoal border border-charcoal-light rounded-xl shadow-2xl z-50 overflow-hidden">
                    <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                        <span className="text-white font-semibold text-sm">Notifications</span>
                        <button
                            onClick={markAllRead}
                            disabled={unread.length === 0}
                            className="text-xs text-butterscotch flex items-center gap-1 disabled:opacity-40 hover:underline"
                        >
                            <CheckCheck size={14} /> Mark all read
                        </button>
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                        {items.length === 0 ? (
                            <div className="px-4 py-10 text-center text-gray-500 text-sm">You're all caught up.</div>
                        ) : items.map(n => {
                            const style = typeStyle[n.type] || typeStyle.sales;
                            const Icon = style.icon;
                            const isRead = readIds.includes(n.id);
                            return (
                                <button
                                    key={n.id}
                                    onClick={() => handleClick(n)}
                                    className={`w-full text-left flex gap-3 px-4 py-3 border-b border-white/5 hover:bg-white/5 transition-colors ${isRead ? 'opacity-60' : ''}`}
                                >
                                    <div className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${style.color}`}>
                                        <Icon size={16} />
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="text-white text-sm font-medium truncate">{n.title}</span>
                                            {!isRead && <span className="w-2 h-2 rounded-full bg-butterscotch shrink-0"></span>}
                                        </div>
                                        <p className="text-xs text-gray-400 truncate">{n.message}</p>
                                        <p className="text-[10px] text-gray-500 mt-0.5">{timeAgo(n.created_at)}</p>
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
