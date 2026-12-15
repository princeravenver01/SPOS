import React, { useState, useEffect } from 'react';
import { POS_SESSION_MESSAGE_KEY } from '../utils/sessionEvents';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Loader2, Delete, Store, User, Keyboard, List, ChevronDown, CheckCircle2 } from 'lucide-react';

export default function CashierLogin() {
    const [username, setUsername] = useState('');
    const [pin, setPin] = useState('');
    const [sessionNotice] = useState(() => {
        const message = sessionStorage.getItem(POS_SESSION_MESSAGE_KEY) || '';
        sessionStorage.removeItem(POS_SESSION_MESSAGE_KEY);
        return message;
    });
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [groupedUsers, setGroupedUsers] = useState({});
    const [lockoutMsg, setLockoutMsg] = useState('');
    const [step, setStep] = useState('login');
    const [authenticatedUser, setAuthenticatedUser] = useState(null);
    const [deviceInfo, setDeviceInfo] = useState(null);
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);

    // Branch selection state
    const [branches, setBranches] = useState([]);
    const [selectedBranchId, setSelectedBranchId] = useState('');
    const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
    const [isManualInput, setIsManualInput] = useState(false);
    
    const { login } = useAuth();
    const navigate = useNavigate();

    const { branchId } = useParams();
    const [searchParams] = useSearchParams();

    // Check if opened from POS Link
    const posLinkDeviceId = searchParams.get('device_id');
    const isFromPosLink = Boolean(posLinkDeviceId);

    // Fetch branches for manual selection
    useEffect(() => {
        const fetchBranches = async () => {
            try {
                // The normal /api/branches route requires an authenticated
                // session. Login must use the existing public branch directory.
                const res = await fetch('/api/auth/kds-branches');
                if (!res.ok) throw new Error(`Branch request failed (${res.status})`);
                const data = await res.json();
                setBranches(Array.isArray(data) ? data : []);
            } catch (err) {
                console.error('Failed to fetch branches', err);
                setBranches([]);
            }
        };
        fetchBranches();
    }, []);

    // Initial setup & Device loading
    useEffect(() => {
        const initDeviceAndBranch = async () => {
            if (isFromPosLink) {
                localStorage.setItem('pos_device_id', posLinkDeviceId);
                try {
                    const devRes = await fetch(`/api/pos-devices`);
                    if (devRes.ok) {
                        const allDevices = await devRes.json();
                        const matchedDevice = allDevices.find(d => d.id.toString() === posLinkDeviceId.toString());
                        if (matchedDevice) {
                            setDeviceInfo(matchedDevice);
                            setSelectedBranchId(matchedDevice.branch_id.toString());
                        }
                    }
                } catch (e) {
                    console.error('Failed to fetch device info', e);
                }
            } else {
                // If not from POS Link, if URL has branchId route param use it, otherwise let cashier select branch
                if (branchId) {
                    setSelectedBranchId(branchId.toString());
                }
            }
        };
        initDeviceAndBranch();
    }, [isFromPosLink, posLinkDeviceId, branchId]);

    // Fetch POS users whenever selectedBranchId or deviceId changes
    useEffect(() => {
        const fetchUsers = async () => {
            if (!selectedBranchId && !posLinkDeviceId) {
                setGroupedUsers({});
                setUsername('');
                return;
            }

            try {
                let url = '/api/auth/pos-users';
                if (posLinkDeviceId) {
                    url += `?device_id=${posLinkDeviceId}`;
                } else if (selectedBranchId) {
                    url += `?branch_id=${selectedBranchId}`;
                }

                const res = await fetch(url);
                const data = await res.json();
                setGroupedUsers(data);
                
                // Auto-select first user if available and in select mode
                const roles = Object.keys(data);
                if (roles.length > 0 && data[roles[0]].length > 0) {
                    setUsername(data[roles[0]][0].username);
                } else {
                    setUsername('');
                }
            } catch (err) {
                console.error('Failed to fetch POS users', err);
            }
        };

        fetchUsers();
    }, [selectedBranchId, posLinkDeviceId]);

    // Check lockout status whenever username changes
    useEffect(() => {
        setPin('');
        setError('');
        
        if (!username) return;
        
        const lockKey = `lockout_${username}`;
        const lockTime = localStorage.getItem(lockKey);
        
        if (lockTime) {
            const timeLeft = parseInt(lockTime) - Date.now();
            if (timeLeft > 0) {
                const minutes = Math.ceil(timeLeft / 60000);
                setLockoutMsg(`Account locked. Try again in ${minutes} minute(s).`);
            } else {
                localStorage.removeItem(lockKey);
                setLockoutMsg('');
            }
        } else {
            setLockoutMsg('');
        }
    }, [username]);

    const handlePinInput = (num) => {
        if (pin.length < 6) {
            setPin(prev => prev + num);
        }
    };

    const handleDelete = () => {
        setPin(prev => prev.slice(0, -1));
    };

    const handleLogin = async (e) => {
        e?.preventDefault();
        
        if (!isFromPosLink && !selectedBranchId) {
            setError('Please select a branch first.');
            return;
        }

        if (!username || !pin) {
            setError('Please enter both username and PIN.');
            return;
        }

        if (lockoutMsg) {
            setError(lockoutMsg);
            return;
        }

        setIsLoading(true);
        setError('');

        const lockKey = `lockout_${username}`;
        const attemptsKey = `attempts_${username}`;

        try {
            const res = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, pin })
            });

            const data = await res.json();

            if (res.ok && data.success) {
                // Clear attempts on success
                localStorage.removeItem(attemptsKey);
                localStorage.removeItem(lockKey);
                
                const user = data.user;
                if (!user.branches || user.branches.length === 0) {
                    setError('You are not assigned to any branches.');
                    return;
                }
                
                const activeBranchMatchId = selectedBranchId || branchId;
                if (activeBranchMatchId && user.branches.some(b => b.id.toString() === activeBranchMatchId.toString())) {
                    user.activeBranch = user.branches.find(b => b.id.toString() === activeBranchMatchId.toString());
                    login(user);
                    navigate('/');
                } else if (user.branches.length === 1) {
                    user.activeBranch = user.branches[0];
                    login(user);
                    navigate('/');
                } else {
                    setAuthenticatedUser(user);
                    setStep('branch_select');
                }
            } else {
                // Handle failed attempt
                let attempts = parseInt(localStorage.getItem(attemptsKey) || '0') + 1;
                
                if (attempts >= 4) {
                    // Lockout for 1 hour (3600000 ms)
                    localStorage.setItem(lockKey, Date.now() + 3600000);
                    localStorage.removeItem(attemptsKey);
                    setLockoutMsg('Account locked for 1 hour due to too many failed attempts.');
                    setError('Account locked for 1 hour due to too many failed attempts.');
                } else {
                    localStorage.setItem(attemptsKey, attempts);
                    setError(data.error || `Invalid PIN. ${4 - attempts} attempts remaining.`);
                }
                
                setPin('');
            }
        } catch (err) {
            console.error('Login error', err);
            setError('Cannot connect to server.');
        } finally {
            setIsLoading(false);
        }
    };

    const handleBranchSelect = (branch) => {
        const user = { ...authenticatedUser, activeBranch: branch };
        login(user);
        navigate('/');
    };

    const activeBranchObj = branches.find(b => b.id.toString() === selectedBranchId?.toString());
    const isUserSelectionEnabled = isFromPosLink || Boolean(selectedBranchId);

    // Handle physical keyboard input for PIN
    useEffect(() => {
        const handleKeyDown = (e) => {
            // If typing into an input field (like the manual username field), don't capture digits as PIN
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
                if (e.key === 'Enter') {
                    // If in username input, maybe advance or submit if PIN ready
                    return;
                }
                return;
            }

            if (!isUserSelectionEnabled) return;

            if (e.key >= '0' && e.key <= '9') {
                e.preventDefault();
                handlePinInput(e.key);
            } else if (e.key === 'Backspace') {
                e.preventDefault();
                handleDelete();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (username && pin && !isLoading && !lockoutMsg) {
                    handleLogin();
                }
            } else if (e.key === 'Escape') {
                setIsBranchDropdownOpen(false);
                setIsDropdownOpen(false);
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isUserSelectionEnabled, username, pin, isLoading, lockoutMsg]);

    if (step === 'branch_select' && authenticatedUser) {
        return (
            <div className="min-h-screen w-full glass-bg flex items-center justify-center font-sans p-4 sm:p-6 overflow-y-auto">
                <div className="bg-[#18181b] p-6 sm:p-8 w-full max-w-[420px] border border-white/10 flex flex-col items-center shadow-2xl rounded-3xl my-auto">
                    <h2 className="text-white text-xl font-bold tracking-widest uppercase mb-6 text-center">Select Branch</h2>
                    <div className="w-full flex flex-col gap-3">
                        {authenticatedUser.branches.map(b => (
                            <button
                                key={b.id}
                                onClick={() => handleBranchSelect(b)}
                                className="w-full py-4 px-6 bg-[#232328] hover:bg-butterscotch hover:text-charcoal border border-white/10 rounded-xl text-white font-medium transition-colors text-left flex justify-between items-center group cursor-pointer"
                            >
                                <span>{b.name}</span>
                                <span className="opacity-0 group-hover:opacity-100 transition-opacity">→</span>
                            </button>
                        ))}
                    </div>
                    <button 
                        onClick={() => {
                            setStep('login');
                            setAuthenticatedUser(null);
                            setPin('');
                        }}
                        className="mt-6 text-sm text-gray-400 hover:text-white transition-colors cursor-pointer"
                    >
                        Back to Login
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen w-full glass-bg flex items-center justify-center font-sans p-3 sm:p-6 md:p-8 overflow-y-auto">
            <form 
                onSubmit={handleLogin}
                className="bg-[#18181b] border border-white/10 p-5 sm:p-8 md:p-10 w-full max-w-[420px] md:max-w-[780px] flex flex-col md:flex-row items-center shadow-2xl rounded-3xl md:gap-10 my-auto"
            >
                {/* Left Column (Logo, Branch Selection, User Select / Input) */}
                <div className="flex flex-col items-center md:items-start w-full flex-1">
                    
                    <div className="mb-4 sm:mb-6 flex flex-col items-center md:items-start w-full">
                        <div className="h-14 w-14 sm:h-18 sm:w-18 md:h-20 md:w-20 rounded-full overflow-hidden border-2 border-butterscotch/60 bg-black flex items-center justify-center mb-2.5 sm:mb-3 shadow-[0_0_15px_rgba(251,189,5,0.3)]">
                            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Silingan" className="h-full w-full object-cover" />
                        </div>
                        <h1 className="text-white text-lg sm:text-xl md:text-2xl font-bold tracking-widest uppercase text-center md:text-left">Cashier Login</h1>
                        {deviceInfo ? (
                            <div className="text-butterscotch text-xs sm:text-sm font-bold tracking-wider uppercase mt-1 text-center md:text-left flex items-center gap-1.5">
                                <span className="inline-block w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                                {deviceInfo.name} <span className="text-gray-500">•</span> {deviceInfo.branch_name}
                            </div>
                        ) : (
                            <p className="text-gray-400 text-xs sm:text-sm mt-1 text-center md:text-left">
                                {isUserSelectionEnabled ? 'Select or enter your cashier account' : 'Please select your branch first'}
                            </p>
                        )}
                    </div>

                    {/* Step 1: Branch Selection (Hidden if loaded via POS Link) */}
                    {!isFromPosLink && (
                        <div className="w-full mb-3.5 relative z-50">
                            <div className="flex items-center justify-between mb-1.5 px-1">
                                <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                    <Store size={13} className="text-butterscotch" />
                                    1. Select Branch
                                </span>
                                {selectedBranchId && (
                                    <span className="text-[11px] text-green-400 flex items-center gap-1 font-medium">
                                        <CheckCircle2 size={12} /> Branch Active
                                    </span>
                                )}
                            </div>

                            <div 
                                onClick={() => {
                                    setIsBranchDropdownOpen(!isBranchDropdownOpen);
                                    setIsDropdownOpen(false);
                                }}
                                className={`bg-[#222227] border rounded-2xl p-3 sm:p-3.5 w-full cursor-pointer flex justify-between items-center transition-all shadow-md group ${
                                    isBranchDropdownOpen ? 'border-butterscotch ring-1 ring-butterscotch/40' : 'border-white/10 hover:border-butterscotch/50'
                                }`}
                            >
                                <div className="flex flex-col text-left">
                                    <span className={`text-sm font-bold ${activeBranchObj ? 'text-white group-hover:text-butterscotch' : 'text-gray-400'}`}>
                                        {activeBranchObj ? activeBranchObj.name : 'Choose a Branch'}
                                    </span>
                                    {activeBranchObj?.address && (
                                        <span className="text-[11px] text-gray-400 truncate max-w-[200px] sm:max-w-[260px]">
                                            {activeBranchObj.address}
                                        </span>
                                    )}
                                </div>
                                <div className="bg-white/5 group-hover:bg-butterscotch/20 p-1.5 sm:p-2 rounded-xl transition-all shrink-0 ml-2">
                                    <ChevronDown size={16} className={`text-gray-400 group-hover:text-butterscotch transition-transform duration-200 ${isBranchDropdownOpen ? 'rotate-180' : ''}`} />
                                </div>
                            </div>

                            {isBranchDropdownOpen && (
                                <>
                                    <div 
                                        className="fixed inset-0 z-40"
                                        onClick={() => setIsBranchDropdownOpen(false)}
                                    ></div>
                                    <div className="absolute top-full left-0 right-0 mt-2 bg-[#202025] border-2 border-butterscotch/40 rounded-2xl overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.85)] z-50 max-h-[220px] overflow-y-auto custom-scrollbar">
                                        {branches.length === 0 ? (
                                            <div className="p-4 text-center text-xs text-gray-400">No branches found</div>
                                        ) : (
                                            branches.map(b => (
                                                <div 
                                                    key={b.id}
                                                    onClick={() => {
                                                        setSelectedBranchId(b.id.toString());
                                                        setIsBranchDropdownOpen(false);
                                                        setIsDropdownOpen(false);
                                                    }}
                                                    className={`px-4 py-3 cursor-pointer text-sm font-medium transition-colors flex items-center justify-between border-b border-white/5 last:border-b-0 hover:bg-butterscotch hover:text-black ${
                                                        selectedBranchId === b.id.toString() ? 'bg-butterscotch/20 text-butterscotch font-bold' : 'text-white bg-[#202025]'
                                                    }`}
                                                >
                                                    <div className="flex flex-col text-left">
                                                        <span>{b.name}</span>
                                                        {b.address && <span className="text-[11px] text-gray-400 opacity-80">{b.address}</span>}
                                                    </div>
                                                    {selectedBranchId === b.id.toString() && <CheckCircle2 size={16} className="text-butterscotch shrink-0" />}
                                                </div>
                                            ))
                                        )}
                                    </div>
                                </>
                            )}
                        </div>
                    )}

                    {/* Step 2: User Select / Manual Username Input */}
                    <div className="w-full mb-4 sm:mb-6 relative z-40">
                        <div className="flex items-center justify-between mb-1.5 px-1">
                            <span className="text-[11px] font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                                <User size={13} className="text-butterscotch" />
                                {!isFromPosLink ? '2. User Account' : 'User Account'}
                            </span>
                            {/* Toggle between dropdown selection and typing username */}
                            <button
                                type="button"
                                disabled={!isUserSelectionEnabled}
                                onClick={() => {
                                    setIsManualInput(!isManualInput);
                                    setIsDropdownOpen(false);
                                    if (!isManualInput) {
                                        setUsername('');
                                    }
                                }}
                                className="text-[11px] font-medium text-butterscotch/90 hover:text-butterscotch flex items-center gap-1 underline underline-offset-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                {isManualInput ? (
                                    <>
                                        <List size={12} /> Select from list
                                    </>
                                ) : (
                                    <>
                                        <Keyboard size={12} /> Input username
                                    </>
                                )}
                            </button>
                        </div>

                        {!isUserSelectionEnabled ? (
                            /* Disabled state until branch is selected */
                            <div className="bg-[#1d1d21] border border-dashed border-white/10 rounded-2xl p-4 w-full text-center text-gray-400 text-xs flex items-center justify-center gap-2">
                                <Store size={14} className="text-gray-400 shrink-0" />
                                Please select a branch first to enable user selection
                            </div>
                        ) : isManualInput ? (
                            /* Manual username input mode */
                            <div className="relative">
                                <input
                                    type="text"
                                    value={username}
                                    onChange={(e) => setUsername(e.target.value)}
                                    placeholder="Enter username"
                                    className="w-full bg-[#222227] border border-white/15 focus:border-butterscotch focus:ring-1 focus:ring-butterscotch/50 rounded-2xl px-4 py-3 sm:py-3.5 text-white font-medium text-sm placeholder:text-gray-500 outline-none transition-all shadow-md"
                                    autoFocus
                                />
                            </div>
                        ) : (
                            /* Grouped users dropdown mode */
                            <div className="relative">
                                <div 
                                    onClick={() => {
                                        setIsDropdownOpen(!isDropdownOpen);
                                        setIsBranchDropdownOpen(false);
                                    }}
                                    className={`bg-[#222227] border rounded-2xl p-3 sm:p-3.5 w-full cursor-pointer flex justify-between items-center transition-all shadow-md group ${
                                        isDropdownOpen ? 'border-butterscotch ring-1 ring-butterscotch/40' : 'border-white/10 hover:border-butterscotch/50'
                                    }`}
                                >
                                    <div className="flex flex-col text-left">
                                        <span className={`text-sm font-bold ${!username ? 'text-gray-400' : 'text-white group-hover:text-butterscotch transition-colors'}`}>
                                            {username ? (
                                                Object.values(groupedUsers).flat().find(u => u.username === username)?.name || username
                                            ) : 'Choose your account'}
                                        </span>
                                    </div>
                                    <div className="bg-white/5 group-hover:bg-butterscotch/20 p-1.5 sm:p-2 rounded-xl transition-all shrink-0 ml-2">
                                        <ChevronDown size={16} className={`text-gray-400 group-hover:text-butterscotch transition-transform duration-200 ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                    </div>
                                </div>

                                {isDropdownOpen && (
                                    <>
                                        <div 
                                            className="fixed inset-0 z-40"
                                            onClick={() => setIsDropdownOpen(false)}
                                        ></div>
                                        <div className="absolute top-full left-0 right-0 mt-2 bg-[#202025] border-2 border-butterscotch/40 rounded-2xl overflow-hidden shadow-[0_12px_40px_rgba(0,0,0,0.85)] z-50 max-h-[260px] overflow-y-auto custom-scrollbar">
                                            {Object.keys(groupedUsers).length === 0 ? (
                                                <div className="p-4 text-center text-xs text-gray-400">No POS users found in this branch</div>
                                            ) : (
                                                Object.keys(groupedUsers).map((role, idx) => (
                                                    <div key={role}>
                                                        {idx > 0 && <div className="h-px bg-white/10 mx-2" />}
                                                        <div className="px-4 py-2 text-[10px] font-bold text-butterscotch tracking-widest uppercase bg-[#161619] border-y border-white/5">
                                                            {role}
                                                        </div>
                                                        {groupedUsers[role].map(user => (
                                                            <div 
                                                                key={user.username}
                                                                onClick={() => {
                                                                    setUsername(user.username);
                                                                    setIsDropdownOpen(false);
                                                                }}
                                                                className={`px-4 py-3 cursor-pointer text-sm font-medium transition-colors hover:bg-butterscotch hover:text-black border-b border-white/5 last:border-b-0 ${
                                                                    username === user.username ? 'bg-butterscotch/20 text-butterscotch font-bold' : 'text-white bg-[#202025]'
                                                                }`}
                                                            >
                                                                {user.name || user.username}
                                                            </div>
                                                        ))}
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </div>

                    {/* PIN Display & Keyboard Prompt */}
                    <div className="mb-2 md:mb-0 h-10 flex flex-col justify-center items-center md:items-start w-full">
                        {pin.length > 0 ? (
                            <div className="flex gap-2.5 sm:gap-3 items-center">
                                {[...Array(pin.length)].map((_, i) => (
                                    <div key={i} className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full bg-butterscotch shadow-[0_0_10px_rgba(251,189,5,0.8)]" />
                                ))}
                            </div>
                        ) : (
                            <div className="text-gray-400 tracking-wider text-xs uppercase text-center md:text-left w-full flex items-center justify-center md:justify-start gap-1.5">
                                <Keyboard size={13} className="text-gray-400" />
                                {isUserSelectionEnabled ? 'Enter PIN (screen pad or keyboard)' : 'Branch selection required'}
                            </div>
                        )}
                    </div>

                    {error && (
                        <div className="text-red-400 text-xs mt-1 text-center md:text-left w-full font-medium">{error}</div>
                    )}
                    {sessionNotice && !error && (
                        <div className="text-amber-300 text-xs mt-1 text-center md:text-left w-full font-medium">
                            {sessionNotice}
                        </div>
                    )}
                </div>

                {/* Right Column (PIN Pad) */}
                <div className="flex flex-col items-center w-full md:w-[260px] shrink-0 border-t md:border-t-0 md:border-l border-white/10 pt-4 md:pt-0 md:pl-8 mt-2 md:mt-0">
                    {lockoutMsg ? (
                        <div className="text-red-400 font-medium mb-4 text-center bg-red-500/10 p-3.5 rounded-xl border border-red-500/20 w-full text-xs">
                            {lockoutMsg}
                        </div>
                    ) : (
                        <div className="grid grid-cols-3 gap-2.5 mb-4 w-full max-w-[240px]">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                                <button 
                                    key={num}
                                    type="button"
                                    disabled={!isUserSelectionEnabled}
                                    onClick={() => handlePinInput(num.toString())}
                                    className="h-12 sm:h-13 py-2 sm:py-3 rounded-full bg-white/5 hover:bg-white/10 active:bg-butterscotch active:text-black border border-white/5 text-white text-base sm:text-lg font-medium transition-colors flex items-center justify-center shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                                >
                                    {num}
                                </button>
                            ))}
                            <button type="button" className="h-12 sm:h-13 rounded-full flex items-center justify-center"></button>
                            <button 
                                type="button"
                                disabled={!isUserSelectionEnabled}
                                onClick={() => handlePinInput('0')}
                                className="h-12 sm:h-13 py-2 sm:py-3 rounded-full bg-white/5 hover:bg-white/10 active:bg-butterscotch active:text-black border border-white/5 text-white text-base sm:text-lg font-medium transition-colors flex items-center justify-center shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                0
                            </button>
                            <button 
                                type="button"
                                disabled={!isUserSelectionEnabled}
                                onClick={handleDelete}
                                className="h-12 sm:h-13 py-2 sm:py-3 rounded-full bg-white/5 hover:bg-white/10 border border-white/5 text-gray-400 hover:text-white transition-colors flex items-center justify-center shadow-sm disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                                <Delete size={20} />
                            </button>
                        </div>
                    )}

                    <button 
                        type="submit"
                        disabled={isLoading || !isUserSelectionEnabled || !username || !pin || !!lockoutMsg}
                        className="w-full max-w-[240px] bg-butterscotch hover:bg-butterscotch/90 disabled:opacity-40 disabled:hover:bg-butterscotch text-charcoal font-black py-3 rounded-xl uppercase tracking-widest text-xs transition-colors shadow-[0_0_15px_rgba(251,189,5,0.2)] flex justify-center items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                    >
                        {isLoading ? <Loader2 className="animate-spin" size={18} /> : 'Login'}
                    </button>
                </div>
            </form>
        </div>
    );
}


