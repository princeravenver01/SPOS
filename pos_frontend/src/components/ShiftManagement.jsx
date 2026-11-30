import React, { useState } from 'react';
import { Menu, Clock, X, Calendar, User, Monitor, ArrowLeft } from 'lucide-react';

import { useAuth } from '../context/AuthContext';

export default function ShiftManagement({ onMenuClick, isShiftOpen, setIsShiftOpen, currentShift, setCurrentShift, setCurrentView }) {
    const { cashier } = useAuth();
    const [activeModal, setActiveModal] = useState(null); // 'cash_management', 'close_shift', 'shift_history'
    const [startingCash, setStartingCash] = useState('0.00');
    const [actualCash, setActualCash] = useState('0.00');
    const [isProcessing, setIsProcessing] = useState(false);
    const [shiftHistory, setShiftHistory] = useState([]);
    const [isLoadingHistory, setIsLoadingHistory] = useState(false);

    const activeDeviceId = localStorage.getItem('pos_device_id');
    const activeBranchId = cashier?.activeBranch?.id;

    const fetchShiftHistory = async () => {
        setIsLoadingHistory(true);
        try {
            let url = `/api/shifts/history?branch_id=${activeBranchId || ''}`;
            if (activeDeviceId) {
                url += `&pos_device_id=${activeDeviceId}`;
            }
            const res = await fetch(url);
            const data = await res.json();
            if (data.success) {
                setShiftHistory(data.history || []);
            }
        } catch (err) {
            console.error('Failed to load shift history:', err);
        } finally {
            setIsLoadingHistory(false);
        }
    };

    const handleOpenHistoryModal = () => {
        setActiveModal('shift_history');
        fetchShiftHistory();
    };

    const renderHistoryModal = () => {
        return (
            <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                <div className="bg-[#18181b] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in-up">
                    <div className="p-5 border-b border-white/10 flex items-center justify-between bg-charcoal">
                        <div className="flex items-center gap-3">
                            <div className="p-2 rounded-xl bg-butterscotch/20 text-butterscotch">
                                <Clock size={20} />
                            </div>
                            <div>
                                <h3 className="text-white font-bold text-lg">Shift History</h3>
                                <p className="text-xs text-gray-400">
                                    {cashier?.activeBranch?.name || 'Current Branch'} 
                                    {activeDeviceId ? ` • POS Device #${activeDeviceId}` : ''}
                                </p>
                            </div>
                        </div>
                        <button 
                            onClick={() => setActiveModal(null)}
                            className="p-2 text-gray-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                        >
                            <X size={20} />
                        </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-5 custom-scrollbar space-y-4">
                        {isLoadingHistory ? (
                            <div className="py-16 text-center text-gray-500">Loading shift history...</div>
                        ) : shiftHistory.length === 0 ? (
                            <div className="py-16 text-center text-gray-500">No past shifts found for this POS device and branch.</div>
                        ) : (
                            shiftHistory.map((shift) => {
                                const isOpen = shift.status === 'open';
                                const diff = parseFloat(shift.difference || 0);
                                return (
                                    <div 
                                        key={shift.id} 
                                        className="bg-[#222227] border border-white/5 hover:border-white/15 rounded-xl p-4 transition-all"
                                    >
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 pb-3 mb-3">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-white text-base">Shift #{shift.id}</span>
                                                <span className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wider ${
                                                    isOpen ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-gray-500/20 text-gray-300'
                                                }`}>
                                                    {shift.status}
                                                </span>
                                                {shift.pos_device_name && (
                                                    <span className="text-[11px] bg-white/5 text-gray-400 px-2 py-0.5 rounded flex items-center gap-1">
                                                        <Monitor size={11} /> {shift.pos_device_name}
                                                    </span>
                                                )}
                                            </div>
                                            <div className="text-xs text-gray-400 flex items-center gap-1">
                                                <User size={13} className="text-butterscotch" /> {shift.cashier_name}
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                            <div>
                                                <span className="text-gray-400 block mb-0.5">Opened</span>
                                                <span className="text-white font-medium">
                                                    {shift.opened_at ? new Date(shift.opened_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '-'}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 block mb-0.5">Closed</span>
                                                <span className="text-white font-medium">
                                                    {shift.closed_at ? new Date(shift.closed_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'Still Open'}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 block mb-0.5">Starting Cash</span>
                                                <span className="text-white font-medium">₱{parseFloat(shift.starting_cash || 0).toFixed(2)}</span>
                                            </div>
                                            <div>
                                                <span className="text-gray-400 block mb-0.5">Cash Payments</span>
                                                <span className="text-emerald-400 font-medium">₱{parseFloat(shift.cash_payments || 0).toFixed(2)}</span>
                                            </div>
                                        </div>

                                        <div className="mt-3 pt-3 border-t border-white/5 flex flex-wrap items-center justify-between text-xs text-gray-400">
                                            <div className="flex gap-4">
                                                <span>Paid In: <strong className="text-white">₱{parseFloat(shift.paid_in || 0).toFixed(2)}</strong></span>
                                                <span>Paid Out: <strong className="text-white">₱{parseFloat(shift.paid_out || 0).toFixed(2)}</strong></span>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <span>Expected: <strong className="text-white">₱{parseFloat(shift.expected_cash || 0).toFixed(2)}</strong></span>
                                                {shift.actual_cash !== null && (
                                                    <span>Actual: <strong className="text-white">₱{parseFloat(shift.actual_cash || 0).toFixed(2)}</strong></span>
                                                )}
                                                {shift.difference !== null && (
                                                    <span className={`font-bold ${diff === 0 ? 'text-gray-400' : diff > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                                        Diff: {diff > 0 ? '+' : ''}₱{diff.toFixed(2)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    <div className="p-4 border-t border-white/10 bg-charcoal flex justify-end">
                        <button 
                            onClick={() => setActiveModal(null)}
                            className="bg-white/10 hover:bg-white/20 text-white font-medium px-5 py-2.5 rounded-xl text-xs uppercase tracking-wider transition-colors cursor-pointer"
                        >
                            Close
                        </button>
                    </div>
                </div>
            </div>
        );
    };

    // If shift is completely closed, show the "Specify cash amount" screen
    if (!isShiftOpen) {
        return (
            <div className="flex-1 flex flex-col relative z-0">
                {/* Header */}
                <header className="h-16 px-4 border-b border-white/5 flex items-center justify-between shrink-0 bg-[#1e1e1e]">
                    <div className="flex items-center gap-2">
                        {setCurrentView && (
                            <button 
                                onClick={() => setCurrentView('Sales')}
                                className="p-2 -ml-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                                title="Back to Sales"
                            >
                                <ArrowLeft size={20} />
                            </button>
                        )}
                        <button 
                            onClick={onMenuClick}
                            className="p-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5"
                            title="Main Menu"
                        >
                            <Menu size={22} />
                        </button>
                        <h1 className="text-xl font-medium text-white tracking-wide">Shift</h1>
                    </div>
                    <button 
                        onClick={handleOpenHistoryModal}
                        title="Shift History"
                        className="p-2 text-gray-400 hover:text-butterscotch transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                    >
                        <Clock size={22} />
                    </button>
                </header>

                {/* Main Content Centered */}
                <div className="flex-1 flex items-center justify-center p-4">
                    <div className="glass-panel p-6 w-[450px]">
                        <p className="text-gray-300 mb-6 text-[15px]">Specify the cash amount in your drawer at the start of the shift</p>
                        
                        <div className="mb-8">
                            <label className="text-xs text-gray-500 mb-1 block">Amount</label>
                            <div className="relative border-b border-gray-600 focus-within:border-butterscotch transition-colors pb-1">
                                <span className="absolute left-0 bottom-1 text-white">₱</span>
                                <input 
                                    type="number"
                                    className="w-full bg-transparent text-white text-lg pl-4 outline-none"
                                    value={startingCash}
                                    onChange={(e) => setStartingCash(e.target.value)}
                                />
                            </div>
                        </div>

                        <button 
                            disabled={isProcessing}
                            onClick={async () => {
                                setIsProcessing(true);
                                try {
                                    const res = await fetch('/api/shifts/open', {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                            cashier_id: cashier.id,
                                            cashier_name: cashier.name || cashier.username,
                                            starting_cash: parseFloat(startingCash),
                                            branch_id: cashier?.activeBranch?.id,
                                            pos_device_id: activeDeviceId || null
                                        })
                                    });
                                    const data = await res.json();
                                    if (data.success) {
                                        const currentParams = new URLSearchParams({
                                            branch_id: String(cashier?.activeBranch?.id || ''),
                                            cashier_id: String(cashier.id),
                                            pos_device_id: String(activeDeviceId || '')
                                        });
                                        const currentRes = await fetch(`/api/shifts/current?${currentParams}`);
                                        const currentData = await currentRes.json();
                                        if (!currentRes.ok || !currentData.success) {
                                            throw new Error(currentData.error || 'The shift opened but could not be reloaded');
                                        }
                                        setCurrentShift(currentData.shift);
                                        setIsShiftOpen(true);
                                        if (setCurrentView) setCurrentView('Sales');
                                    } else {
                                        alert(data.error || 'Failed to open shift');
                                    }
                                } catch (err) {
                                    console.error(err);
                                    alert('Failed to connect to the server. Is the backend running?');
                                } finally {
                                    setIsProcessing(false);
                                }
                            }}
                            className="w-full border border-butterscotch/80 text-butterscotch font-medium py-3 text-sm tracking-widest hover:bg-butterscotch/10 transition-colors uppercase disabled:opacity-50 cursor-pointer"
                        >
                            {isProcessing ? 'Opening...' : 'Open Shift'}
                        </button>
                    </div>
                </div>

                {activeModal === 'shift_history' && renderHistoryModal()}
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col relative z-0">
            {/* Header */}
            <header className="h-16 px-4 border-b border-white/5 flex items-center justify-between shrink-0 bg-[#1e1e1e]">
                <div className="flex items-center gap-2">
                    {setCurrentView && (
                        <button 
                            onClick={() => setCurrentView('Sales')}
                            className="p-2 -ml-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                            title="Back to Sales"
                        >
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <button 
                        onClick={onMenuClick}
                        className="p-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5"
                        title="Main Menu"
                    >
                        <Menu size={22} />
                    </button>
                    <h1 className="text-xl font-medium text-white tracking-wide">Shift</h1>
                </div>
                <button 
                    onClick={handleOpenHistoryModal}
                    title="Shift History"
                    className="p-2 text-gray-400 hover:text-butterscotch transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                >
                    <Clock size={22} />
                </button>
            </header>

            {/* Main Content Area */}
            <div className="flex-1 overflow-y-auto custom-scrollbar p-6 flex flex-col items-center">
                <div className="w-full max-w-[700px] glass-panel p-6 bg-[#1a1a1c]/80 border-0 shadow-lg">
                    
                    {/* Action Buttons */}
                    <div className="flex gap-4 mb-8">
                        <button 
                            onClick={() => setActiveModal('cash_management')}
                            className="flex-1 border border-butterscotch/80 text-butterscotch font-medium py-3 text-sm tracking-widest hover:bg-butterscotch/10 transition-colors uppercase"
                        >
                            Cash Management
                        </button>
                        <button 
                            onClick={() => setActiveModal('close_shift')}
                            className="flex-1 border border-butterscotch/80 text-butterscotch font-medium py-3 text-sm tracking-widest hover:bg-butterscotch/10 transition-colors uppercase"
                        >
                            Close Shift
                        </button>
                    </div>

                    {/* Shift Info */}
                    <div className="space-y-4 mb-8">
                        <div className="text-gray-300 text-[15px]">Shift ID: {currentShift?.id || '-'}</div>
                        <div className="flex justify-between text-[15px] border-b border-white/10 pb-4">
                            <span className="text-gray-300">Shift opened: {currentShift?.cashier_name || cashier?.name || '-'}</span>
                            <span className="text-gray-300">
                                {currentShift?.opened_at ? new Date(currentShift.opened_at).toLocaleString() : '-'}
                            </span>
                        </div>
                    </div>

                    {/* Cash Drawer Section */}
                    <div className="mb-8">
                        <h3 className="text-butterscotch/90 font-medium mb-4 text-sm tracking-wide">Cash drawer</h3>
                        
                        <div className="space-y-4 text-[15px]">
                            <div className="flex justify-between">
                                <span className="text-gray-300">Starting cash</span>
                                <span className="text-white">₱{parseFloat(currentShift?.starting_cash || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Cash payments</span>
                                <span className="text-white">₱{parseFloat(currentShift?.cash_payments || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Cash refunds</span>
                                <span className="text-white">₱{parseFloat(currentShift?.cash_refunds || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Paid in</span>
                                <span className="text-white">₱{parseFloat(currentShift?.paid_in || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Paid out</span>
                                <span className="text-white">₱{parseFloat(currentShift?.paid_out || 0).toLocaleString(undefined, {minimumFractionDigits: 2})}</span>
                            </div>
                            <div className="flex justify-between font-bold pt-2 border-t border-white/5 mt-4">
                                <span className="text-white">Expected cash amount</span>
                                <span className="text-white">
                                    ₱{(
                                        parseFloat(currentShift?.starting_cash || 0) + 
                                        parseFloat(currentShift?.cash_payments || 0) - 
                                        parseFloat(currentShift?.cash_refunds || 0) + 
                                        parseFloat(currentShift?.paid_in || 0) - 
                                        parseFloat(currentShift?.paid_out || 0)
                                    ).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </span>
                            </div>
                        </div>
                    </div>

                    {/* Sales Summary Section */}
                    <div>
                        <h3 className="text-butterscotch/90 font-medium mb-4 text-sm tracking-wide">Sales summary</h3>
                        
                        <div className="space-y-4 text-[15px]">
                            <div className="flex justify-between font-bold">
                                <span className="text-white">Gross sales</span>
                                <span className="text-white">₱{parseFloat(currentShift?.gross_sales || 0).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Refunds</span>
                                <span className="text-white">₱{parseFloat(currentShift?.refunds || 0).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-300">Discounts</span>
                                <span className="text-white">₱{parseFloat(currentShift?.discounts || 0).toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between font-bold pt-2 border-t border-white/5 mt-4">
                                <span className="text-white">Net sales</span>
                                <span className="text-white">₱{parseFloat(currentShift?.net_sales || 0).toFixed(2)}</span>
                            </div>
                        </div>
                    </div>

                </div>
            </div>

            {/* Cash Management Modal */}
            {activeModal === 'cash_management' && (
                <div className="fixed inset-0 z-[60] bg-[#121212]/95 backdrop-blur flex flex-col">
                    <header className="h-16 px-4 flex items-center gap-4 bg-[#1e1e1e] border-b border-white/5 shrink-0">
                        <button onClick={() => setActiveModal(null)} className="p-2 -ml-2 text-gray-400 hover:text-white transition-colors rounded-full">
                            <span className="text-2xl leading-none">&times;</span>
                        </button>
                        <h2 className="text-lg font-medium text-white">Cash management</h2>
                    </header>
                    <div className="flex-1 flex justify-center p-8">
                        <div className="glass-panel bg-[#1a1a1c]/80 p-8 w-full max-w-[600px] border-0 h-fit mt-10">
                            <div className="mb-8">
                                <label className="text-xs text-gray-500 mb-1 block">Amount</label>
                                <div className="relative border-b border-gray-600 focus-within:border-butterscotch transition-colors pb-1">
                                    <span className="absolute left-0 bottom-1 text-white">₱</span>
                                    <input id="spos-cash-move-amount" type="number" defaultValue="0.00" className="w-full bg-transparent text-white text-lg pl-4 outline-none" />
                                </div>
                            </div>
                            <div className="mb-10">
                                <label className="text-xs text-gray-500 mb-1 block">Comment</label>
                                <div className="border-b border-gray-600 focus-within:border-butterscotch transition-colors pb-1">
                                    <input id="spos-cash-move-comment" type="text" className="w-full bg-transparent text-white text-lg outline-none" />
                                </div>
                            </div>
                            <div className="flex gap-4">
                                <button
                                    onClick={async () => {
                                        const amt = document.getElementById('spos-cash-move-amount')?.value;
                                        const comment = document.getElementById('spos-cash-move-comment')?.value;
                                        if (!currentShift?.id || !(Number(amt) > 0)) return;
                                        const res = await fetch('/api/shifts/cash-movement', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ shift_id: currentShift.id, type: 'pay_in', amount: Number(amt), reason: comment })
                                        });
                                        if (res.ok) {
                                            const d = await res.json();
                                            if (d.shift) setCurrentShift(prev => ({ ...prev, ...d.shift }));
                                            setActiveModal(null);
                                        }
                                    }}
                                    className="flex-1 border border-white/20 text-gray-300 hover:text-white font-medium py-3 text-sm tracking-widest hover:bg-white/5 transition-colors uppercase"
                                >
                                    Pay In
                                </button>
                                <button
                                    onClick={async () => {
                                        const amt = document.getElementById('spos-cash-move-amount')?.value;
                                        const comment = document.getElementById('spos-cash-move-comment')?.value;
                                        if (!currentShift?.id || !(Number(amt) > 0)) return;
                                        const res = await fetch('/api/shifts/cash-movement', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ shift_id: currentShift.id, type: 'pay_out', amount: Number(amt), reason: comment })
                                        });
                                        if (res.ok) {
                                            const d = await res.json();
                                            if (d.shift) setCurrentShift(prev => ({ ...prev, ...d.shift }));
                                            setActiveModal(null);
                                        }
                                    }}
                                    className="flex-1 border border-white/20 text-gray-300 hover:text-white font-medium py-3 text-sm tracking-widest hover:bg-white/5 transition-colors uppercase"
                                >
                                    Pay Out
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Close Shift Modal */}
            {activeModal === 'close_shift' && (
                <div className="fixed inset-0 z-[60] bg-[#121212]/95 backdrop-blur flex flex-col">
                    <header className="h-16 px-4 flex items-center gap-4 bg-[#1e1e1e] border-b border-white/5 shrink-0">
                        <button onClick={() => setActiveModal(null)} className="p-2 -ml-2 text-gray-400 hover:text-white transition-colors rounded-full">
                            <span className="text-2xl leading-none">&times;</span>
                        </button>
                        <h2 className="text-lg font-medium text-white">Close shift</h2>
                        <div className="ml-auto">
                            <Clock size={20} className="text-gray-400" />
                        </div>
                    </header>
                    <div className="flex-1 flex justify-center p-8">
                        <div className="glass-panel bg-[#1a1a1c]/80 p-8 w-full max-w-[600px] border-0 h-fit mt-10">
                            
                            <div className="flex justify-between items-center mb-6 text-[15px]">
                                <span className="text-gray-300">Expected cash amount</span>
                                <span className="text-white">
                                    ₱{(
                                        parseFloat(currentShift?.starting_cash || 0) + 
                                        parseFloat(currentShift?.cash_payments || 0) - 
                                        parseFloat(currentShift?.cash_refunds || 0) + 
                                        parseFloat(currentShift?.paid_in || 0) - 
                                        parseFloat(currentShift?.paid_out || 0)
                                    ).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </span>
                            </div>
                            
                            <div className="flex justify-between items-end mb-6 text-[15px]">
                                <span className="text-gray-300 mb-1">Actual cash amount</span>
                                <div className="w-[150px] relative border-b border-gray-600 focus-within:border-butterscotch transition-colors pb-1">
                                    <span className="absolute left-0 bottom-1 text-white">₱</span>
                                    <input 
                                        type="number" 
                                        value={actualCash}
                                        onChange={(e) => setActualCash(e.target.value)}
                                        className="w-full bg-transparent text-white text-right text-lg outline-none" 
                                    />
                                </div>
                            </div>

                            <div className="flex justify-between items-center font-bold mb-8 pb-8 border-b border-white/10 text-[15px]">
                                <span className="text-white">Difference</span>
                                <span className="text-white">
                                    ₱{(
                                        parseFloat(actualCash || 0) - (
                                            parseFloat(currentShift?.starting_cash || 0) + 
                                            parseFloat(currentShift?.cash_payments || 0) - 
                                            parseFloat(currentShift?.cash_refunds || 0) + 
                                            parseFloat(currentShift?.paid_in || 0) - 
                                            parseFloat(currentShift?.paid_out || 0)
                                        )
                                    ).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                </span>
                            </div>

                            <button 
                                disabled={isProcessing}
                                onClick={async () => {
                                    setIsProcessing(true);
                                    try {
                                        const expected = (
                                            parseFloat(currentShift?.starting_cash || 0) + 
                                            parseFloat(currentShift?.cash_payments || 0) - 
                                            parseFloat(currentShift?.cash_refunds || 0) + 
                                            parseFloat(currentShift?.paid_in || 0) - 
                                            parseFloat(currentShift?.paid_out || 0)
                                        );
                                        const actual = parseFloat(actualCash || 0);
                                        
                                        const res = await fetch('/api/shifts/close', {
                                            method: 'POST',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({
                                                shift_id: currentShift.id,
                                                expected_cash: expected,
                                                actual_cash: actual,
                                                difference: actual - expected
                                            })
                                        });
                                        const data = await res.json();
                                        if (data.success) {
                                            setActiveModal(null);
                                            setIsShiftOpen(false);
                                            setCurrentShift(null);
                                        } else {
                                            alert(data.error || 'Failed to close shift');
                                        }
                                    } catch (err) {
                                        console.error(err);
                                    } finally {
                                        setIsProcessing(false);
                                    }
                                }}
                                className="w-full border border-butterscotch/80 text-butterscotch font-medium py-3 text-sm tracking-widest hover:bg-butterscotch/10 transition-colors uppercase disabled:opacity-50"
                            >
                                {isProcessing ? 'Closing...' : 'Close Shift'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Shift History Modal */}
            {activeModal === 'shift_history' && renderHistoryModal()}

        </div>
    );
}
