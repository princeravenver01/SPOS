import React, { useState, useEffect, useMemo } from 'react';
import { kdsStorageKey, removeServedKdsTicket } from '../utils/kdsAndSaving';
import { useParams, useNavigate } from 'react-router-dom';
import { 
    Clock, 
    UserCircle, 
    X, 
    Maximize, 
    RefreshCw, 
    Layers, 
    Lock, 
    KeyRound, 
    LogOut, 
    AlertCircle, 
    ShieldCheck, 
    Store,
    LayoutGrid,
    MapPin,
    Search,
    GripVertical,
    ChevronRight,
    ChevronDown,
    Utensils,
    Receipt,
    CheckCircle2,
    SlidersHorizontal,
    Eye
} from 'lucide-react';

function LiveTablesView() {
    const { branchId: rawBranchId } = useParams();
    const [allBranches, setAllBranches] = useState([]);
    const [selectedBranchId, setSelectedBranchId] = useState(rawBranchId || '1');
    const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
    const navigate = useNavigate();

    // Authenticated Branch for Live Dashboard
    const [authBranch, setAuthBranch] = useState(() => {
        const stored = sessionStorage.getItem(`spos_dashboard_auth_${rawBranchId || '1'}`);
        if (stored) {
            try { return JSON.parse(stored); } catch (e) { return null; }
        }
        return null;
    });

    const [branchInfo, setBranchInfo] = useState(null);
    const [pinInput, setPinInput] = useState('');
    const [loginError, setLoginError] = useState('');
    const [isVerifying, setIsVerifying] = useState(false);

    // Dashboard Data
    const [areas, setAreas] = useState([]);
    const [tables, setTables] = useState([]);
    const [openTicketsList, setOpenTicketsList] = useState([]);
    const [activeAreaId, setActiveAreaId] = useState(null);
    const [activeTablePreview, setActiveTablePreview] = useState(null);
    const [reservationModal, setReservationModal] = useState(null);
    const [reservations, setReservations] = useState([]);
    const [customers, setCustomers] = useState([]);
    const [lastUpdated, setLastUpdated] = useState(new Date());

    // View Mode: 'map' | 'tickets' (Toast/KDS Expediter style open ticket columns)
    const [viewMode, setViewMode] = useState('map'); // 'map' | 'tickets'
    const [ticketFilterSearch, setTicketFilterSearch] = useState('');
    const [selectedTicketDetail, setSelectedTicketDetail] = useState(null);
    const [customTicketOrder, setCustomTicketOrder] = useState(() => {
        try {
            const saved = localStorage.getItem(kdsStorageKey(selectedBranchId));
            return saved ? JSON.parse(saved) : [];
        } catch {
            return [];
        }
    });
    const [draggedTicketId, setDraggedTicketId] = useState(null);
    const [dragOverTicketId, setDragOverTicketId] = useState(null);

    useEffect(() => {
        try {
            const saved = localStorage.getItem(kdsStorageKey(selectedBranchId));
            setCustomTicketOrder(saved ? JSON.parse(saved) : []);
        } catch {
            setCustomTicketOrder([]);
        }
    }, [selectedBranchId]);

    // Live elapsed timer ticker (updates every second for ticket ages)
    const [currentTimestamp, setCurrentTimestamp] = useState(Date.now());
    useEffect(() => {
        const timer = setInterval(() => setCurrentTimestamp(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    // Ordered & Filtered Tickets for the Stacked / Expediter view (Invoked before any early returns to satisfy React Rules of Hooks)
    const orderedTickets = useMemo(() => {
        const query = ticketFilterSearch.toLowerCase().trim();
        let list = [...openTicketsList];

        if (query) {
            list = list.filter(t => {
                const idStr = String(t.id);
                const nameStr = (t.ticket_name || '').toLowerCase();
                const serverStr = (t.employee_name || '').toLowerCase();
                const tableObj = tables.find(tbl => tbl.id == t.table_id);
                const tableName = (tableObj?.name || '').toLowerCase();
                const itemsMatch = (t.items || []).some(item => (item.name || '').toLowerCase().includes(query));
                return idStr.includes(query) || nameStr.includes(query) || serverStr.includes(query) || tableName.includes(query) || itemsMatch;
            });
        }

        // Apply custom drag-and-drop order if present
        if (customTicketOrder.length > 0) {
            list.sort((a, b) => {
                const indexA = customTicketOrder.indexOf(a.id);
                const indexB = customTicketOrder.indexOf(b.id);
                if (indexA !== -1 && indexB !== -1) return indexA - indexB;
                if (indexA !== -1) return -1;
                if (indexB !== -1) return 1;
                return new Date(a.created_at) - new Date(b.created_at);
            });
        } else {
            // Default: oldest tickets first (highest priority)
            list.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
        }

        return list;
    }, [openTicketsList, ticketFilterSearch, customTicketOrder, tables]);


    // Format elapsed duration
    const getElapsedDuration = (createdAt) => {
        if (!createdAt) return '00:00';
        const start = new Date(createdAt).getTime();
        const diffSec = Math.max(0, Math.floor((currentTimestamp - start) / 1000));
        const hrs = Math.floor(diffSec / 3600);
        const mins = Math.floor((diffSec % 3600) / 60);
        const secs = diffSec % 60;
        if (hrs > 0) {
            return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        }
        return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    };

    const getElapsedMinutes = (createdAt) => {
        if (!createdAt) return 0;
        const diffMs = currentTimestamp - new Date(createdAt).getTime();
        return Math.floor(diffMs / 60000);
    };

    // Fetch branch info on load
    useEffect(() => {
        fetch('/api/auth/kds-branches')
            .then(res => res.json())
            .then(data => {
                if (Array.isArray(data) && data.length > 0) {
                    setAllBranches(data);
                    const b = data.find(x => String(x.id) === String(selectedBranchId)) || data[0];
                    if (b) {
                        setBranchInfo(b);
                        setSelectedBranchId(String(b.id));
                        const stored = sessionStorage.getItem(`spos_dashboard_auth_${b.id}`);
                        if (stored) {
                            try { setAuthBranch(JSON.parse(stored)); } catch (e) {}
                        }
                    }
                }
            })
            .catch(err => console.error('Failed to fetch branches', err));
    }, [selectedBranchId]);

    // Handle 4-digit PIN verification for Live Dashboard
    const handlePinSubmit = async (e) => {
        if (e) e.preventDefault();
        if (!pinInput || pinInput.length !== 4) {
            setLoginError('Please enter a 4-digit PIN');
            return;
        }

        setIsVerifying(true);
        setLoginError('');
        try {
            const res = await fetch('/api/auth/kds-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    branch_id: selectedBranchId,
                    pin: pinInput
                })
            });

            const data = await res.json();
            if (res.ok && data.success) {
                const sessionData = { branch_id: data.branch.id, branch_name: data.branch.name };
                sessionStorage.setItem(`spos_dashboard_auth_${selectedBranchId}`, JSON.stringify(sessionData));
                setAuthBranch(sessionData);
                setPinInput('');
            } else {
                setLoginError(data.error || 'Invalid 4-digit Dashboard PIN');
                setPinInput('');
            }
        } catch (err) {
            console.error('Login error', err);
            setLoginError('Server connection error. Please try again.');
        } finally {
            setIsVerifying(false);
        }
    };

    const handleDashboardLogout = () => {
        fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
        sessionStorage.removeItem(`spos_dashboard_auth_${selectedBranchId}`);
        setAuthBranch(null);
        setPinInput('');
        setLoginError('');
    };

    // Data Loaders for Live Dashboard
    const fetchAreas = async () => {
        if (!authBranch) return;
        try {
            const res = await fetch(`/api/areas?branch_id=${authBranch.branch_id}`);
            if (!res.ok) return;
            const data = await res.json();
            if (Array.isArray(data)) {
                setAreas(data);
                if (data.length > 0 && !activeAreaId) {
                    setActiveAreaId(data[0].id);
                }
            }
        } catch (error) {
            console.error('Failed to fetch areas', error);
        }
    };

    const fetchTables = async () => {
        if (!authBranch) return;
        try {
            const res = await fetch(`/api/tables?branch_id=${authBranch.branch_id}`);
            if (!res.ok) return;
            const data = await res.json();
            if (Array.isArray(data)) {
                setTables(data);
            }
        } catch (error) {
            console.error('Failed to fetch tables', error);
        }
    };

    const fetchOpenTicketsData = async () => {
        if (!authBranch) return;
        try {
            const res = await fetch(`/api/orders/open?branch_id=${authBranch.branch_id}&include_kds=1`);
            if (!res.ok) return;
            const data = await res.json();
            if (Array.isArray(data)) {
                setOpenTicketsList(data);
                setLastUpdated(new Date());
            }
        } catch (error) {
            console.error('Failed to fetch open tickets', error);
        }
    };

    const handleMarkKdsServed = async (orderId) => {
        try {
            const res = await fetch(`/api/orders/${orderId}/kds-status`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ kds_status: 'served' })
            });
            if (res.ok) {
                setOpenTicketsList(prev => removeServedKdsTicket(prev, orderId));
            }
        } catch (err) {
            console.error('Failed to mark KDS served', err);
        }
    };

    const fetchReservations = async () => {
        if (!authBranch) return;
        try {
            const res = await fetch(`/api/reservations?branch_id=${authBranch.branch_id}&status=upcoming`);
            const data = await res.json();
            if (Array.isArray(data)) {
                setReservations(data);
            }
        } catch (error) {
            console.error('Failed to fetch reservations', error);
        }
    };

    const fetchCustomers = async () => {
        if (!authBranch) return;
        try {
            const res = await fetch(`/api/customers?branch_id=${authBranch.branch_id}`);
            const data = await res.json();
            if (Array.isArray(data)) {
                setCustomers(data);
            }
        } catch (error) {
            console.error('Failed to fetch customers', error);
        }
    };

    const [isManualSyncing, setIsManualSyncing] = useState(false);

    const handleManualSync = async () => {
        if (!authBranch || isManualSyncing) return;
        setIsManualSyncing(true);
        try {
            await Promise.all([
                fetchOpenTicketsData(),
                fetchTables(),
                fetchReservations(),
                fetchAreas()
            ]);
        } finally {
            setTimeout(() => setIsManualSyncing(false), 500);
        }
    };

    // Load data when authenticated + 2-second high-speed real-time polling loop
    useEffect(() => {
        if (!authBranch) return;
        fetchAreas();
        fetchTables();
        fetchOpenTicketsData();
        fetchReservations();
        fetchCustomers();

        // 2-second polling loop for 100% real-time syncing across all hostings & proxies
        const pollInterval = setInterval(() => {
            fetchOpenTicketsData();
            fetchTables();
        }, 2000);

        // Immediate sync on tab focus or visibility change
        const handleFocus = () => {
            if (document.visibilityState === 'visible') {
                fetchOpenTicketsData();
                fetchTables();
            }
        };
        window.addEventListener('focus', handleFocus);
        document.addEventListener('visibilitychange', handleFocus);

        // SSE Real-time Feed (Instant push when supported by proxy)
        let eventSource = null;
        try {
            eventSource = new EventSource('/api/orders/stream');
            eventSource.onmessage = () => {
                fetchOpenTicketsData();
                fetchTables();
                fetchReservations();
            };
            eventSource.onerror = () => {
                // Polling handles gracefully
            };
        } catch (e) {}

        return () => {
            clearInterval(pollInterval);
            window.removeEventListener('focus', handleFocus);
            document.removeEventListener('visibilitychange', handleFocus);
            if (eventSource) eventSource.close();
        };
    }, [authBranch]);

    // Handle PIN key press
    const handleKeyPress = (num) => {
        if (pinInput.length < 4 && !isVerifying) {
            const next = pinInput + num;
            setPinInput(next);
            if (next.length === 4) {
                verifyPinDirect(next);
            }
        }
    };

    const verifyPinDirect = async (pinValue) => {
        setIsVerifying(true);
        setLoginError('');
        try {
            const res = await fetch('/api/auth/kds-login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ branch_id: selectedBranchId, pin: pinValue })
            });
            const data = await res.json();
            if (data.success) {
                const sessionData = { branch_id: data.branch.id, branch_name: data.branch.name };
                sessionStorage.setItem(`spos_dashboard_auth_${selectedBranchId}`, JSON.stringify(sessionData));
                setAuthBranch(sessionData);
                setPinInput('');
            } else {
                setLoginError(data.error || 'Invalid 4-digit PIN');
                setPinInput('');
            }
        } catch {
            setLoginError('Server connection error. Please try again.');
            setPinInput('');
        } finally {
            setIsVerifying(false);
        }
    };

    // If NOT authenticated with the 4-digit Dashboard PIN, show PIN Login Screen
    if (!authBranch) {
        return (
            <div className="min-h-screen w-full max-w-full overflow-x-hidden bg-[#141517] flex items-center justify-center p-3 sm:p-4 font-sans select-none overflow-y-auto">
                <div className="bg-[#1e2023] border border-butterscotch/30 rounded-3xl w-full max-w-md p-4 sm:p-8 shadow-2xl flex flex-col items-center animate-fade-in-up my-auto">
                    <div className="w-14 h-14 rounded-2xl bg-butterscotch/15 text-butterscotch flex items-center justify-center mb-3 shadow-lg shadow-butterscotch/10">
                        <Store size={28} />
                    </div>

                    <h1 className="text-xl font-black tracking-wider uppercase text-white mb-1">Live Dashboard</h1>
                    <p className="text-xs text-gray-400 mb-5 text-center">
                        Select a branch to view real-time tables & kitchen tickets
                    </p>

                    {/* Branch Selection Dropdown */}
                    {allBranches.length > 0 && (
                        <div className="w-full mb-4 relative z-50">
                            <label className="text-[11px] font-bold text-gray-400 uppercase tracking-wider block mb-1.5 px-1">
                                <span className="flex items-center gap-1.5">
                                    <Store size={13} className="text-butterscotch" />
                                    Select Branch
                                </span>
                            </label>
                            
                            <div 
                                onClick={() => setIsBranchDropdownOpen(!isBranchDropdownOpen)}
                                className={`bg-[#141517] border rounded-2xl p-3 sm:p-3.5 w-full cursor-pointer flex justify-between items-center transition-all shadow-md group ${
                                    isBranchDropdownOpen ? 'border-butterscotch ring-1 ring-butterscotch/40' : 'border-white/10 hover:border-butterscotch/50'
                                }`}
                            >
                                <div className="flex flex-col text-left overflow-hidden">
                                    <span className={`text-sm font-bold truncate ${branchInfo ? 'text-white group-hover:text-butterscotch' : 'text-gray-400'}`}>
                                        {branchInfo ? branchInfo.name : 'Choose a Branch'}
                                    </span>
                                    {branchInfo?.address && (
                                        <span className="text-[11px] text-gray-400 truncate max-w-[240px]">
                                            {branchInfo.cityName ? `${branchInfo.cityName} • ` : ''}{branchInfo.address}
                                        </span>
                                    )}
                                </div>
                                <div className="bg-white/5 group-hover:bg-butterscotch/20 p-1.5 rounded-xl transition-all shrink-0 ml-2">
                                    <ChevronDown size={16} className={`text-gray-400 group-hover:text-butterscotch transition-transform duration-200 ${isBranchDropdownOpen ? 'rotate-180' : ''}`} />
                                </div>
                            </div>

                            {/* Dropdown Menu */}
                            {isBranchDropdownOpen && (
                                <div className="absolute top-full left-0 right-0 mt-2 bg-[#1e2023] border border-white/10 rounded-2xl shadow-2xl overflow-hidden max-h-56 overflow-y-auto z-50 animate-fade-in-up">
                                    {allBranches.map(br => {
                                        const isSelected = String(br.id) === String(selectedBranchId);
                                        return (
                                            <div
                                                key={br.id}
                                                onClick={() => {
                                                    setSelectedBranchId(String(br.id));
                                                    setBranchInfo(br);
                                                    setIsBranchDropdownOpen(false);
                                                    const stored = sessionStorage.getItem(`spos_dashboard_auth_${br.id}`);
                                                    if (stored) {
                                                        try { setAuthBranch(JSON.parse(stored)); } catch { setAuthBranch(null); }
                                                    } else {
                                                        setAuthBranch(null);
                                                    }
                                                    setPinInput('');
                                                    setLoginError('');
                                                }}
                                                className={`p-3.5 flex items-center justify-between cursor-pointer transition-colors border-b border-white/5 last:border-b-0 ${
                                                    isSelected ? 'bg-butterscotch/15 text-butterscotch font-bold' : 'hover:bg-white/5 text-gray-200'
                                                }`}
                                            >
                                                <div className="flex flex-col text-left">
                                                    <span className="text-sm font-bold">{br.name}</span>
                                                    <span className="text-[11px] text-gray-400 truncate max-w-[240px]">
                                                        {br.cityName ? `${br.cityName} • ` : ''}{br.address}
                                                    </span>
                                                </div>
                                                {isSelected && <CheckCircle2 size={16} className="text-butterscotch shrink-0" />}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    )}

                    <div className="w-full border-t border-white/10 pt-3 mb-3 text-center">
                        <span className="text-xs text-gray-300 font-medium">
                            Enter 4-Digit PIN for <span className="text-butterscotch font-bold">{branchInfo?.name || 'Branch'}</span>
                        </span>
                    </div>

                    {loginError && (
                        <div className="w-full mb-3 p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                            <AlertCircle size={15} className="shrink-0" />
                            <span>{loginError}</span>
                        </div>
                    )}

                    {/* 4-Digit PIN Indicators */}
                    <div className="flex gap-4 mb-5">
                        {[0, 1, 2, 3].map(i => (
                            <div 
                                key={i}
                                className={`w-4 h-4 rounded-full transition-all duration-200 ${
                                    pinInput.length > i 
                                        ? 'bg-butterscotch scale-125 shadow-[0_0_12px_rgba(251,189,5,0.8)]' 
                                        : 'bg-white/10 border border-white/20'
                                }`}
                            />
                        ))}
                    </div>

                    {/* Numeric Keypad */}
                    <div className="grid grid-cols-3 gap-2.5 w-full max-w-[280px] mb-4">
                        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                            <button
                                key={num}
                                type="button"
                                disabled={isVerifying}
                                onClick={() => handleKeyPress(String(num))}
                                className="h-12 rounded-2xl bg-white/5 hover:bg-white/10 active:bg-butterscotch/20 text-white font-bold text-lg transition-all border border-white/5 shadow-md flex items-center justify-center active:scale-95 cursor-pointer disabled:opacity-50"
                            >
                                {num}
                            </button>
                        ))}
                        <button
                            type="button"
                            onClick={() => {
                                setPinInput('');
                                setLoginError('');
                            }}
                            className="h-12 rounded-2xl bg-white/5 hover:bg-white/10 text-red-400 font-bold text-xs uppercase tracking-wider transition-all border border-white/5 flex items-center justify-center active:scale-95 cursor-pointer"
                        >
                            CLEAR
                        </button>
                        <button
                            type="button"
                            disabled={isVerifying}
                            onClick={() => handleKeyPress('0')}
                            className="h-12 rounded-2xl bg-white/5 hover:bg-white/10 active:bg-butterscotch/20 text-white font-bold text-lg transition-all border border-white/5 shadow-md flex items-center justify-center active:scale-95 cursor-pointer disabled:opacity-50"
                        >
                            0
                        </button>
                        <button
                            type="button"
                            onClick={() => setPinInput(prev => prev.slice(0, -1))}
                            className="h-12 rounded-2xl bg-white/5 hover:bg-white/10 text-gray-300 font-bold text-base transition-all border border-white/5 flex items-center justify-center active:scale-95 cursor-pointer"
                        >
                            ⌫
                        </button>
                    </div>

                    <div className="text-[11px] text-gray-500 text-center">
                        PIN is configured in Admin Settings → Branches
                    </div>
                </div>
            </div>
        );
    }

    const activeArea = areas.find(a => a.id === activeAreaId) || areas[0];
    const filteredTables = tables.filter(t => t.area_id === activeAreaId);

    const getTableTickets = (tableId) => {
        return openTicketsList.filter(ot => ot.table_id === tableId);
    };

    // Drag and Drop handlers
    const handleDragStart = (e, ticketId) => {
        setDraggedTicketId(ticketId);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(ticketId));
    };

    const handleDragOver = (e, targetTicketId) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (dragOverTicketId !== targetTicketId) {
            setDragOverTicketId(targetTicketId);
        }
    };

    const handleDrop = (e, targetTicketId) => {
        e.preventDefault();
        if (!draggedTicketId || draggedTicketId === targetTicketId) {
            setDraggedTicketId(null);
            setDragOverTicketId(null);
            return;
        }

        const currentIds = orderedTickets.map(t => t.id);
        const fromIndex = currentIds.indexOf(draggedTicketId);
        const toIndex = currentIds.indexOf(targetTicketId);

        if (fromIndex !== -1 && toIndex !== -1) {
            const updated = [...currentIds];
            const [moved] = updated.splice(fromIndex, 1);
            updated.splice(toIndex, 0, moved);
            setCustomTicketOrder(updated);
            try {
                localStorage.setItem(kdsStorageKey(selectedBranchId), JSON.stringify(updated));
            } catch (err) {
                console.error('Failed to save ticket order', err);
            }
        }

        setDraggedTicketId(null);
        setDragOverTicketId(null);
    };

    const handleDragEnd = () => {
        setDraggedTicketId(null);
        setDragOverTicketId(null);
    };

    const resetTicketOrder = () => {
        setCustomTicketOrder([]);
        try {
            localStorage.removeItem(kdsStorageKey(selectedBranchId));
        } catch {}
    };

    return (
        <div className="h-screen bg-charcoal-dark text-white font-sans overflow-hidden flex flex-col relative select-none">
            {/* Top Navigation Bar */}
            <div className="flex flex-wrap sm:flex-nowrap justify-between items-center px-3 sm:px-5 py-2 sm:py-2.5 border-b border-white/10 bg-charcoal z-20 shadow-xl shrink-0 gap-2">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-butterscotch flex items-center justify-center shadow-lg shadow-butterscotch/20 text-charcoal-dark font-black shrink-0">
                        <Utensils size={17} />
                    </div>
                    <div className="min-w-0">
                        <div className="flex items-center gap-1.5 sm:gap-2">
                            <h1 className="text-sm sm:text-base font-bold tracking-wide uppercase text-white leading-tight truncate">
                                {authBranch.branch_name || 'Live Operations'}
                            </h1>
                            <span className="hidden xs:inline text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-butterscotch/20 text-butterscotch border border-butterscotch/30 uppercase tracking-widest shrink-0">
                                Live
                            </span>
                        </div>
                        <p className="hidden md:block text-[11px] text-gray-400 font-medium">Expediter & Dining Dashboard</p>
                    </div>
                </div>

                {/* View Switcher: Floor Map vs Stacked Tickets */}
                <div className="flex items-center bg-black/40 p-0.5 sm:p-1 rounded-xl border border-white/10 shadow-inner shrink-0">
                    <button
                        onClick={() => setViewMode('map')}
                        className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                            viewMode === 'map'
                                ? 'bg-butterscotch text-charcoal-dark shadow-md shadow-butterscotch/20'
                                : 'text-gray-400 hover:text-white hover:bg-white/5'
                        }`}
                    >
                        <MapPin size={13} />
                        <span className="hidden xs:inline">Dining</span> Map
                    </button>
                    <button
                        onClick={() => setViewMode('tickets')}
                        className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer relative ${
                            viewMode === 'tickets'
                                ? 'bg-butterscotch text-charcoal-dark shadow-md shadow-butterscotch/20'
                                : 'text-gray-400 hover:text-white hover:bg-white/5'
                        }`}
                    >
                        <LayoutGrid size={13} />
                        <span className="hidden xs:inline">Stacked</span> Tickets
                        {openTicketsList.length > 0 && (
                            <span className={`text-[10px] font-black px-1.5 py-0.2 rounded-full ${
                                viewMode === 'tickets' ? 'bg-charcoal text-butterscotch' : 'bg-red-500 text-white'
                            }`}>
                                {openTicketsList.length}
                            </span>
                        )}
                    </button>
                </div>

                {/* Live Status and Actions */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto sm:ml-0">
                    <button
                        onClick={handleManualSync}
                        disabled={isManualSyncing}
                        className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-butterscotch/15 hover:bg-butterscotch/25 text-butterscotch border border-butterscotch/30 text-xs font-bold transition-all cursor-pointer active:scale-95"
                        title="Click to force refresh tickets"
                    >
                        <RefreshCw size={13} className={isManualSyncing ? 'animate-spin' : ''} />
                        <span>{isManualSyncing ? 'Syncing...' : 'Sync'}</span>
                    </button>

                    <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs font-bold text-emerald-400">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                        Live
                    </div>

                    <button
                        onClick={handleDashboardLogout}
                        className="flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-400 text-xs font-bold transition-colors cursor-pointer active:scale-95"
                        title="Lock Dashboard"
                    >
                        <LogOut size={13} /> <span className="hidden xs:inline">Exit</span>
                    </button>
                </div>
            </div>

            {/* View Mode 1: DINING MAP */}
            {viewMode === 'map' && (
                <div className="flex-1 flex flex-col md:flex-row overflow-hidden animate-fade-in">
                    {/* Mobile Area Picker Tab Bar */}
                    {areas.length > 1 && (
                        <div className="md:hidden flex gap-1.5 overflow-x-auto p-2 bg-charcoal border-b border-white/10 shrink-0 custom-scrollbar">
                            {areas.map(area => (
                                <button
                                    key={area.id}
                                    onClick={() => setActiveAreaId(area.id)}
                                    className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                                        activeAreaId === area.id 
                                            ? 'bg-butterscotch text-charcoal' 
                                            : 'bg-white/5 text-gray-300 hover:text-white'
                                    }`}
                                >
                                    {area.name}
                                </button>
                            ))}
                        </div>
                    )}

                    {/* Desktop Area Sidebar */}
                    <div className="w-56 border-r border-white/10 bg-charcoal overflow-y-auto hidden md:block shrink-0">
                        <div className="p-4">
                            <h2 className="text-[10px] text-butterscotch uppercase font-bold tracking-widest mb-4">Dining Areas</h2>
                            <div className="space-y-2">
                                {areas.map(area => (
                                    <button
                                        key={area.id}
                                        onClick={() => setActiveAreaId(area.id)}
                                        className={`w-full text-left p-3 rounded-xl transition-all duration-300 flex items-center justify-between cursor-pointer ${
                                            activeAreaId === area.id 
                                                ? 'bg-butterscotch text-charcoal-dark font-bold shadow-lg shadow-butterscotch/20 translate-x-1' 
                                                : 'bg-white/5 text-gray-300 hover:text-white hover:bg-white/10 hover:translate-x-1'
                                        }`}
                                    >
                                        <span className="text-xs tracking-wide">{area.name}</span>
                                        {activeAreaId === area.id && (
                                            <div className="w-2 h-2 rounded-full bg-charcoal-dark"></div>
                                        )}
                                    </button>
                                ))}
                            </div>
                        </div>
                    </div>

                    {/* Table Map Canvas */}
                    <div className="flex-1 p-2 sm:p-4 relative overflow-auto flex flex-col items-center justify-center bg-charcoal-dark/50">
                        {(activeArea?.map_image_url || activeArea?.map_image) ? (
                            <div 
                                className="relative border border-white/10 shadow-2xl rounded-2xl overflow-hidden w-full max-w-[800px] aspect-[4/3] max-h-[75vh]"
                                style={{ 
                                    backgroundImage: `url(${activeArea.map_image_url || activeArea.map_image})`,
                                    backgroundSize: 'contain',
                                    backgroundPosition: 'center',
                                    backgroundRepeat: 'no-repeat',
                                    backgroundColor: '#121316'
                                }}
                            >
                                {/* Dashed lines for merged tables */}
                                <svg className="absolute inset-0 w-full h-full pointer-events-none z-0">
                                    {filteredTables.filter(t => t.merged_with_table_id).map(childTable => {
                                        const parentTable = filteredTables.find(t => t.id == childTable.merged_with_table_id);
                                        if (!parentTable) return null;
                                        const parentX = parentTable.x_position !== undefined && parentTable.x_position !== null ? parentTable.x_position : (parentTable.x_coord || 50);
                                        const parentY = parentTable.y_position !== undefined && parentTable.y_position !== null ? parentTable.y_position : (parentTable.y_coord || 50);
                                        const childX = childTable.x_position !== undefined && childTable.x_position !== null ? childTable.x_position : (childTable.x_coord || 50);
                                        const childY = childTable.y_position !== undefined && childTable.y_position !== null ? childTable.y_position : (childTable.y_coord || 50);
                                        return (
                                            <line 
                                                key={`line-${childTable.id}`}
                                                x1={`${parentX}%`}
                                                y1={`${parentY}%`}
                                                x2={`${childX}%`}
                                                y2={`${childY}%`}
                                                stroke="#f59e0b"
                                                strokeWidth="3"
                                                strokeDasharray="6,4"
                                                className="opacity-70"
                                            />
                                        );
                                    })}
                                </svg>

                                {/* Tables on Map */}
                                {filteredTables.map(table => {
                                    if (table.is_enabled === false) return null;

                                    const isChild = !!table.merged_with_table_id;
                                    const parentId = table.merged_with_table_id || table.id;
                                    const familyTableIds = [parentId, ...tables.filter(t => t.merged_with_table_id == parentId).map(t => t.id)];
                                    
                                    const tickets = openTicketsList ? openTicketsList.filter(ot => familyTableIds.some(fid => fid == ot.table_id)) : [];
                                    const isOccupied = tickets.length > 0;
                                    const isReserved = reservations.some(r => r.table_id === table.id);

                                    const posX = table.x_position !== undefined && table.x_position !== null ? table.x_position : (table.x_coord || 50);
                                    const posY = table.y_position !== undefined && table.y_position !== null ? table.y_position : (table.y_coord || 50);

                                    return (
                                        <button
                                            key={table.id}
                                            onClick={() => isOccupied && setActiveTablePreview(table)}
                                            className={`absolute w-12 h-12 sm:w-16 sm:h-16 border-2 rounded-full flex flex-col items-center justify-center shadow-lg transform -translate-x-1/2 -translate-y-1/2 group transition-all hover:scale-110 focus:outline-none cursor-pointer ${
                                                isChild 
                                                    ? 'bg-white/10 border-dashed border-gray-400 opacity-80' 
                                                    : isOccupied 
                                                    ? 'bg-rose-600 border-rose-400 shadow-rose-900/50' 
                                                    : isReserved
                                                    ? 'bg-amber-500/80 border-amber-300'
                                                    : 'bg-butterscotch border-white hover:bg-butterscotch/90'
                                            }`}
                                            style={{ 
                                                left: `${posX}%`, 
                                                top: `${posY}%`,
                                            }}
                                        >
                                            <span className={`font-bold leading-none text-xs sm:text-base ${isOccupied ? 'text-white' : isReserved ? 'text-charcoal-dark' : 'text-charcoal-dark'}`}>
                                                {table.name}
                                            </span>
                                            <span className={`text-[8px] sm:text-[9px] leading-none mt-0.5 sm:mt-1 font-bold tracking-wider ${isOccupied ? 'text-white/80' : 'text-charcoal-dark/70'}`}>
                                                CAP:{table.capacity}
                                            </span>
                                            
                                            {/* Occupied Indicators */}
                                            {isOccupied && (
                                                <div className="absolute -top-1.5 -right-1.5 bg-rose-600 text-white text-[10px] sm:text-xs font-black rounded-full w-5 h-5 sm:w-6 sm:h-6 flex items-center justify-center border border-charcoal-dark shadow-xl">
                                                    {tickets.length}
                                                </div>
                                            )}

                                            {/* Hover tooltip for occupied tables */}
                                            {isOccupied && (
                                                <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 bg-charcoal border border-white/20 rounded-xl shadow-2xl p-2.5 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-50 text-left">
                                                    <div className="text-[10px] font-bold text-butterscotch uppercase tracking-widest mb-1 border-b border-white/10 pb-1 flex justify-between">
                                                        <span>Open Tickets</span>
                                                        <span>{tickets.length} active</span>
                                                    </div>
                                                    <div className="space-y-1.5 max-h-32 overflow-y-auto custom-scrollbar">
                                                        {tickets.map(t => (
                                                            <div key={t.id} className="flex justify-between items-center text-xs">
                                                                <span className="text-white truncate font-medium" title={t.ticket_name}>{t.ticket_name || `Ticket #${t.id}`}</span>
                                                                <span className="text-butterscotch font-bold">₱{parseFloat(t.gross_amount || t.total_amount || 0).toFixed(2)}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="flex-1 flex flex-col items-center justify-center border border-dashed border-white/10 rounded-2xl w-full max-w-2xl text-center p-8">
                                <MapPin size={40} className="text-gray-600 mb-2" />
                                <p className="text-gray-400 font-medium text-sm">No floor map uploaded for this dining area.</p>
                                <p className="text-xs text-gray-500 mt-1">Switch to "Stacked Tickets" above to view active tickets in Toast-style grid view.</p>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* View Mode 2: STACKED TICKETS EXPEDITER VIEW (Toast / KDS Grid) */}
            {viewMode === 'tickets' && (
                <div className="flex-1 flex flex-col overflow-hidden bg-[#18191c] animate-fade-in">
                    
                    {/* Sub-header Toolbar: Filter, Search, Quick Counts, Reset Order */}
                    <div className="px-3 sm:px-5 py-2 sm:py-2.5 bg-[#202226] border-b border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
                        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 w-full sm:w-auto">
                            {/* Search Tickets */}
                            <div className="relative flex items-center w-full sm:w-auto">
                                <Search size={14} className="absolute left-3 text-gray-400" />
                                <input
                                    type="text"
                                    placeholder="Search ticket #, table, item..."
                                    value={ticketFilterSearch}
                                    onChange={e => setTicketFilterSearch(e.target.value)}
                                    className="bg-black/40 border border-white/10 rounded-xl pl-8 pr-7 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-butterscotch w-full sm:w-64 md:w-80 transition-colors"
                                />
                                {ticketFilterSearch && (
                                    <button 
                                        onClick={() => setTicketFilterSearch('')}
                                        className="absolute right-2.5 text-gray-400 hover:text-white"
                                    >
                                        <X size={12} />
                                    </button>
                                )}
                            </div>

                            <span className="text-xs text-gray-400 font-semibold shrink-0">
                                <span className="text-butterscotch font-bold">{orderedTickets.length}</span> open {orderedTickets.length === 1 ? 'ticket' : 'tickets'}
                            </span>
                        </div>

                        {/* Drag and Drop instructions & reset button */}
                        <div className="flex items-center gap-2 sm:gap-3 shrink-0 ml-auto sm:ml-0">
                            <span className="text-[11px] text-gray-400 hidden lg:inline flex items-center gap-1.5">
                                <GripVertical size={13} className="text-butterscotch" />
                                Drag & drop ticket headers to prioritize
                            </span>
                            {customTicketOrder.length > 0 && (
                                <button
                                    onClick={resetTicketOrder}
                                    className="text-xs font-bold text-gray-400 hover:text-butterscotch px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
                                >
                                    Reset Order
                                </button>
                            )}
                        </div>
                    </div>

                    {/* Horizontal Multi-Column Tickets Stack Container */}
                    <div className="flex-1 overflow-x-auto overflow-y-hidden p-3 sm:p-4 flex gap-3 sm:gap-4 snap-x snap-mandatory custom-scrollbar">
                        {orderedTickets.length === 0 ? (
                            <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
                                <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 flex items-center justify-center text-gray-500 mb-3">
                                    <CheckCircle2 size={32} className="text-emerald-500" />
                                </div>
                                <h3 className="text-lg font-bold text-white">All Caught Up!</h3>
                                <p className="text-xs text-gray-400 mt-1 max-w-sm">
                                    {ticketFilterSearch ? 'No open tickets match your search filter.' : 'There are currently no active open tickets for this branch.'}
                                </p>
                            </div>
                        ) : (
                            orderedTickets.map((ticket, colIdx) => {
                                const tableObj = tables.find(t => t.id == ticket.table_id);
                                const elapsedMins = getElapsedMinutes(ticket.created_at);
                                const isUrgent = elapsedMins >= 25;
                                const isWarning = elapsedMins >= 15 && !isUrgent;
                                const isDragging = draggedTicketId === ticket.id;
                                const isOver = dragOverTicketId === ticket.id;

                                return (
                                    <div
                                        key={ticket.id}
                                        draggable
                                        onDragStart={e => handleDragStart(e, ticket.id)}
                                        onDragOver={e => handleDragOver(e, ticket.id)}
                                        onDrop={e => handleDrop(e, ticket.id)}
                                        onDragEnd={handleDragEnd}
                                        className={`w-[85vw] sm:w-72 md:w-80 flex-shrink-0 snap-center flex flex-col rounded-2xl border transition-all duration-200 bg-[#212328] shadow-2xl overflow-hidden cursor-grab active:cursor-grabbing ${
                                            isOver ? 'border-butterscotch scale-[1.02] shadow-[0_0_20px_rgba(251,189,5,0.3)]' :
                                            isDragging ? 'opacity-40 border-dashed border-butterscotch' :
                                            isUrgent ? 'border-rose-500/60 shadow-rose-950/40' :
                                            isWarning ? 'border-amber-500/50 shadow-amber-950/30' :
                                            'border-white/10 hover:border-white/20'
                                        }`}
                                    >
                                        {/* Toast-Style Expediter Header */}
                                        <div className={`p-3 border-b flex items-center justify-between transition-colors ${
                                            isUrgent ? 'bg-gradient-to-r from-rose-900/90 to-rose-700/80 border-rose-500/40 text-white' :
                                            isWarning ? 'bg-gradient-to-r from-amber-900/80 to-amber-700/70 border-amber-500/40 text-white' :
                                            'bg-[#2c2f36] border-white/10 text-white'
                                        }`}>
                                            <div className="flex items-center gap-2 overflow-hidden">
                                                <GripVertical size={16} className="text-white/40 hover:text-white shrink-0 cursor-grab" />
                                                <div className="truncate">
                                                    <div className="flex items-center gap-1.5">
                                                        <span className="font-black text-sm tracking-tight text-white">
                                                            #{String(ticket.id).padStart(4, '0')}
                                                        </span>
                                                        <span className="text-[11px] font-bold px-1.5 py-0.2 rounded bg-black/40 border border-white/10 text-butterscotch truncate">
                                                            {tableObj ? tableObj.name : 'No Table'}
                                                        </span>
                                                    </div>
                                                    <p className="text-[11px] text-gray-200 truncate font-semibold mt-0.5">
                                                        {ticket.ticket_name || `Ticket #${ticket.id}`}
                                                    </p>
                                                </div>
                                            </div>

                                            {/* Live Duration Badge */}
                                            <div className="flex flex-col items-end shrink-0 pl-2">
                                                <div className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-black font-mono shadow-sm ${
                                                    isUrgent ? 'bg-rose-500 text-white animate-pulse' :
                                                    isWarning ? 'bg-amber-500 text-charcoal-dark' :
                                                    'bg-black/50 text-white border border-white/10'
                                                }`}>
                                                    <Clock size={11} />
                                                    {getElapsedDuration(ticket.created_at)}
                                                </div>
                                                <span className="text-[9px] text-gray-300 font-bold uppercase tracking-wider mt-0.5">
                                                    {ticket.dining_option_name || 'Dine in'}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Sub-Header: Staff, Pax & Opened Time */}
                                        <div className="px-3.5 py-2 bg-black/20 border-b border-white/5 flex items-center justify-between text-[11px] text-gray-400">
                                            <div className="flex items-center gap-1.5 truncate">
                                                <UserCircle size={13} className="text-gray-400 shrink-0" />
                                                <span className="text-gray-300 font-medium truncate">{ticket.employee_name || 'Staff'}</span>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                {ticket.pax > 0 && (
                                                    <span className="font-semibold text-gray-300">Pax: {ticket.pax}</span>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => handleMarkKdsServed(ticket.id)}
                                                    className="px-2 py-0.5 rounded bg-emerald-600/80 hover:bg-emerald-500 text-white text-[10px] font-bold uppercase tracking-wider transition-colors"
                                                >
                                                    Done / Served
                                                </button>
                                                <span className="text-gray-500 font-mono">
                                                    {new Date(ticket.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Dense Items Grid / Stack */}
                                        <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar max-h-[calc(100vh-270px)]">
                                            {(!ticket.items || ticket.items.length === 0) ? (
                                                <div className="py-8 text-center text-xs text-gray-500 italic">
                                                    No items attached
                                                </div>
                                            ) : (
                                                ticket.items.map((item, idx) => (
                                                    <div 
                                                        key={idx}
                                                        className="p-2.5 rounded-xl bg-black/30 border border-white/5 hover:border-white/15 transition-colors space-y-1"
                                                    >
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="flex items-start gap-2">
                                                                <span className="w-5 h-5 rounded-md bg-butterscotch/20 border border-butterscotch/30 text-butterscotch font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                                                                    {parseFloat(item.quantity)}
                                                                </span>
                                                                <div>
                                                                    <div className="font-bold text-xs text-white leading-tight">
                                                                        {item.name}
                                                                        {item.variant_name && (
                                                                            <span className="ml-1.5 text-[10px] text-amber-300 font-semibold bg-amber-500/15 px-1.5 py-0.2 rounded">
                                                                                {item.variant_name}
                                                                            </span>
                                                                        )}
                                                                    </div>
                                                                    {/* Modifiers */}
                                                                    {item.selected_modifiers && item.selected_modifiers.length > 0 && (
                                                                        <div className="flex flex-wrap gap-1 mt-1">
                                                                            {item.selected_modifiers.map((m, mIdx) => (
                                                                                <span key={mIdx} className="text-[10px] text-gray-400 bg-white/5 border border-white/5 px-1.5 py-0.2 rounded">
                                                                                    +{m.name}
                                                                                </span>
                                                                            ))}
                                                                        </div>
                                                                    )}
                                                                    {/* Kitchen instructions / comments */}
                                                                    {item.comment && (
                                                                        <p className="text-[10px] text-rose-300 italic mt-0.5 font-medium">
                                                                            * {item.comment}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            </div>
                                                            <span className="text-xs text-gray-300 font-semibold shrink-0">
                                                                ₱{(parseFloat(item.quantity) * parseFloat(item.price)).toFixed(2)}
                                                            </span>
                                                        </div>
                                                    </div>
                                                ))
                                            )}
                                        </div>

                                        {/* Ticket Footer: Total Amount & View Details Action */}
                                        <div className="p-3 bg-black/40 border-t border-white/10 flex items-center justify-between shrink-0">
                                            <div>
                                                <span className="text-[10px] text-gray-400 uppercase font-bold block leading-none">Total Due</span>
                                                <span className="text-sm font-black text-butterscotch leading-tight">
                                                    ₱{parseFloat(ticket.total_amount || ticket.gross_amount || 0).toFixed(2)}
                                                </span>
                                            </div>
                                            <button
                                                onClick={() => setSelectedTicketDetail(ticket)}
                                                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-butterscotch hover:text-charcoal-dark text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer active:scale-95"
                                            >
                                                <Eye size={12} />
                                                View Details
                                            </button>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            )}

            {/* Table Details Modal for Map View */}
            {activeTablePreview && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in" onClick={() => setActiveTablePreview(null)}>
                    <div className="bg-[#1e2023] border border-white/10 rounded-2xl w-full max-w-lg p-6 shadow-2xl animate-fade-in-up" onClick={e => e.stopPropagation()}>
                        <div className="flex justify-between items-center mb-4 pb-3 border-b border-white/10">
                            <div>
                                <h3 className="text-lg font-bold text-butterscotch">{activeTablePreview.name} Details</h3>
                                <p className="text-xs text-gray-400">Capacity: {activeTablePreview.capacity} Guests</p>
                            </div>
                            <button onClick={() => setActiveTablePreview(null)} className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="space-y-4 max-h-[60vh] overflow-y-auto custom-scrollbar">
                            {getTableTickets(activeTablePreview.id).map(ticket => (
                                <div key={ticket.id} className="p-4 rounded-xl bg-black/30 border border-white/5 space-y-2">
                                    <div className="flex justify-between items-center">
                                        <span className="font-bold text-white text-sm">{ticket.ticket_name || `Ticket #${ticket.id}`}</span>
                                        <span className="text-butterscotch font-bold text-sm">₱{parseFloat(ticket.total_amount).toFixed(2)}</span>
                                    </div>
                                    <div className="text-xs text-gray-400 flex items-center justify-between">
                                        <span>Server: {ticket.employee_name || 'Staff'}</span>
                                        <span className="font-mono text-butterscotch">Open for: {getElapsedDuration(ticket.created_at)}</span>
                                    </div>
                                    <div className="pt-2 border-t border-white/5 space-y-1">
                                        {ticket.items?.map((item, idx) => (
                                            <div key={idx} className="flex justify-between text-xs text-gray-300">
                                                <span>{item.quantity}x {item.name}</span>
                                                <span>₱{(item.quantity * item.price).toFixed(2)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {/* Complete Ticket Details Modal (For Manager Inspection) */}
            {selectedTicketDetail && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in" onClick={() => setSelectedTicketDetail(null)}>
                    <div className="bg-[#1e2023] border border-white/10 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-5 animate-fade-in-up" onClick={e => e.stopPropagation()}>
                        
                        {/* Header */}
                        <div className="flex items-center justify-between pb-3 border-b border-white/10">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-butterscotch/15 text-butterscotch flex items-center justify-center font-black">
                                    <Receipt size={20} />
                                </div>
                                <div>
                                    <div className="flex items-center gap-2">
                                        <h3 className="text-base font-bold text-white">
                                            Ticket #{String(selectedTicketDetail.id).padStart(4, '0')}
                                        </h3>
                                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-butterscotch/20 text-butterscotch border border-butterscotch/30 uppercase">
                                            {selectedTicketDetail.status || 'open'}
                                        </span>
                                    </div>
                                    <p className="text-xs text-gray-400 mt-0.5">{selectedTicketDetail.ticket_name || `Ticket #${selectedTicketDetail.id}`}</p>
                                </div>
                            </div>
                            <button 
                                onClick={() => setSelectedTicketDetail(null)}
                                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 cursor-pointer"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {/* Detailed Metrics Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                                <span className="text-[10px] text-gray-400 uppercase font-semibold block">Time Open</span>
                                <span className="text-xs font-bold text-butterscotch font-mono">
                                    {getElapsedDuration(selectedTicketDetail.created_at)}
                                </span>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                                <span className="text-[10px] text-gray-400 uppercase font-semibold block">Table</span>
                                <span className="text-xs font-bold text-white">
                                    {tables.find(t => t.id == selectedTicketDetail.table_id)?.name || 'Unassigned'}
                                </span>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                                <span className="text-[10px] text-gray-400 uppercase font-semibold block">Server</span>
                                <span className="text-xs font-bold text-white truncate block">
                                    {selectedTicketDetail.employee_name || 'Staff'}
                                </span>
                            </div>
                            <div className="p-2.5 rounded-xl bg-black/30 border border-white/5">
                                <span className="text-[10px] text-gray-400 uppercase font-semibold block">Pax</span>
                                <span className="text-xs font-bold text-white">
                                    {selectedTicketDetail.pax || 1} Guests
                                </span>
                            </div>
                        </div>

                        {/* Full Items Breakdown */}
                        <div>
                            <div className="text-xs font-bold text-gray-300 uppercase tracking-wider mb-2 flex justify-between items-center">
                                <span>Ordered Items</span>
                                <span className="text-gray-500 font-normal">{(selectedTicketDetail.items || []).length} lines</span>
                            </div>
                            <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                                {(selectedTicketDetail.items || []).map((item, idx) => (
                                    <div key={idx} className="p-3 rounded-xl bg-black/40 border border-white/5 flex justify-between items-start">
                                        <div className="space-y-0.5">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-xs text-white">
                                                    {parseFloat(item.quantity)}x {item.name}
                                                </span>
                                                {item.variant_name && (
                                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-butterscotch/15 text-butterscotch font-semibold">
                                                        {item.variant_name}
                                                    </span>
                                                )}
                                            </div>
                                            {item.selected_modifiers && item.selected_modifiers.length > 0 && (
                                                <div className="text-[11px] text-gray-400">
                                                    Modifiers: {item.selected_modifiers.map(m => m.name).join(', ')}
                                                </div>
                                            )}
                                            {item.comment && (
                                                <div className="text-[11px] text-rose-400 italic">
                                                    Notes: {item.comment}
                                                </div>
                                            )}
                                        </div>
                                        <span className="text-xs font-bold text-gray-200">
                                            ₱{(parseFloat(item.quantity) * parseFloat(item.price)).toFixed(2)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Financial Totals */}
                        <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 space-y-1.5">
                            <div className="flex justify-between text-xs text-gray-400">
                                <span>Gross Amount</span>
                                <span>₱{parseFloat(selectedTicketDetail.gross_amount || selectedTicketDetail.total_amount || 0).toFixed(2)}</span>
                            </div>
                            {parseFloat(selectedTicketDetail.discount_amount || 0) > 0 && (
                                <div className="flex justify-between text-xs text-butterscotch">
                                    <span>Discount ({selectedTicketDetail.discount_name || 'Promo'})</span>
                                    <span>-₱{parseFloat(selectedTicketDetail.discount_amount).toFixed(2)}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-sm font-bold text-white pt-2 border-t border-white/10">
                                <span>Total Amount</span>
                                <span className="text-butterscotch">₱{parseFloat(selectedTicketDetail.total_amount).toFixed(2)}</span>
                            </div>
                        </div>

                        {/* Footer Close */}
                        <div className="pt-2">
                            <button
                                onClick={() => setSelectedTicketDetail(null)}
                                className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer"
                            >
                                Close Details
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

export default LiveTablesView;
