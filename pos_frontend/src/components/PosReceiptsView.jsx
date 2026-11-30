import React, { useState, useEffect, useMemo } from 'react';
import { Search, Menu, ArrowLeft, MoreVertical, CreditCard, Banknote, Mail, Printer, Loader2, Check, AlertCircle, X, RotateCcw, Send, CheckCircle2, AlertTriangle } from 'lucide-react';

export default function PosReceiptsView({ cashier, currentShift, onBack, onMenuClick }) {
    const [receipts, setReceipts] = useState([]);
    const [selectedReceiptId, setSelectedReceiptId] = useState(null);
    const [searchTerm, setSearchTerm] = useState('');
    const [loading, setLoading] = useState(true);
    const [showMenu, setShowMenu] = useState(false);
    // Printer Modal (Supports multiple printers selection & status for Receipt or Kitchen Ticket)
    const [printerSelectModal, setPrinterSelectModal] = useState({ 
        isOpen: false, 
        mode: 'receipt', // 'receipt' | 'kitchen'
        printers: [], 
        loading: false, 
        selectedPrinterIds: [], 
        status: 'idle', // 'idle' | 'printing' | 'success' | 'error'
        message: ''
    });

    // Refund Modal
    const [refundModal, setRefundModal] = useState({
        isOpen: false,
        refundAmount: '',
        reason: 'Customer Request',
        restockItems: true,
        isProcessing: false,
        error: '',
        successMsg: ''
    });

    // Send Digital Receipt Modal
    const [emailReceiptModal, setEmailReceiptModal] = useState({
        isOpen: false,
        email: '',
        isSending: false,
        error: '',
        successMsg: ''
    });

    const branchId = cashier?.activeBranch?.id;

    const selectedReceipt = useMemo(() => {
        return receipts.find(r => r.id === selectedReceiptId) || null;
    }, [receipts, selectedReceiptId]);

    const formatCurrency = (amount) => {
        const val = parseFloat(amount);
        if (isNaN(val)) return '₱0.00';
        return `₱${val.toFixed(2)}`;
    };

    const formatTime = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    };

    const formatDateTime = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr);
        if (isNaN(d.getTime())) return '';
        return d.toLocaleString('en-US', { 
            month: 'short', 
            day: 'numeric', 
            year: 'numeric', 
            hour: '2-digit', 
            minute: '2-digit' 
        });
    };

    const fetchHistory = async () => {
        setLoading(true);
        try {
            const url = branchId 
                ? `/api/orders/history?branch_id=${branchId}`
                : `/api/orders/history`;
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                setReceipts(data);
                if (data.length > 0 && !selectedReceiptId) {
                    setSelectedReceiptId(data[0].id);
                }
            }
        } catch (err) {
            console.error('Failed to fetch receipt history:', err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchHistory();
    }, [branchId]);

    const openPrinterSelect = async (mode = 'receipt') => {
        if (!selectedReceipt) return;
        setShowMenu(false);
        setPrinterSelectModal({ 
            isOpen: true, 
            mode,
            printers: [], 
            loading: true, 
            selectedPrinterIds: [], 
            status: 'idle', 
            message: '' 
        });
        try {
            const bId = branchId || selectedReceipt.branch_id || '';
            const res = await fetch(`/api/printers?branch_id=${bId}`);
            let list = [];
            if (res.ok) list = await res.json();
            if (list.length === 0) {
                const fallbackRes = await fetch('/api/printers');
                if (fallbackRes.ok) list = await fallbackRes.json();
            }
            const activeDevId = selectedReceipt.pos_device_id || localStorage.getItem('pos_device_id');
            const targetType = mode === 'kitchen' ? 'kitchen' : 'counter';
            const matchedPrinter = list.find(p => p.type === targetType && String(p.pos_device_id || '') === String(activeDevId || ''))
                || list.find(p => p.type === targetType)
                || list[0]
                || null;

            setPrinterSelectModal({
                isOpen: true,
                mode,
                printers: list,
                loading: false,
                selectedPrinterIds: matchedPrinter ? [matchedPrinter.id] : (list.length > 0 ? [list[0].id] : []),
                status: 'idle',
                message: ''
            });
        } catch (e) {
            console.error('Failed to load printers:', e);
            setPrinterSelectModal({ isOpen: true, mode, printers: [], loading: false, selectedPrinterIds: [], status: 'error', message: 'Failed to load printers' });
        }
    };

    const togglePrinterSelection = (printerId) => {
        setPrinterSelectModal(prev => {
            const ids = prev.selectedPrinterIds || [];
            if (ids.includes(printerId)) {
                return { ...prev, selectedPrinterIds: ids.filter(id => id !== printerId) };
            } else {
                return { ...prev, selectedPrinterIds: [...ids, printerId] };
            }
        });
    };

    const confirmPrintMulti = async () => {
        if (!selectedReceipt || printerSelectModal.selectedPrinterIds.length === 0) return;
        const isKitchen = printerSelectModal.mode === 'kitchen';
        setPrinterSelectModal(prev => ({ 
            ...prev, 
            status: 'printing', 
            message: isKitchen 
                ? 'Sending kitchen ticket to selected printer(s)...' 
                : 'Sending receipt to selected printer(s)...' 
        }));
        
        const devId = selectedReceipt.pos_device_id || localStorage.getItem('pos_device_id') || null;
        const receiptPayload = {
            orderId: selectedReceipt.id,
            is_reprint: true,
            created_at: selectedReceipt.created_at,
            receipt_number: `POS-${selectedReceipt.id}`,
            store_name: cashier?.activeBranch?.name || selectedReceipt.branch_name || 'SILINGAN GASTRO',
            branch_address: cashier?.activeBranch?.address || selectedReceipt.branch_address || '',
            branch_phone: cashier?.activeBranch?.phone || selectedReceipt.branch_phone || '',
            pos_device_name: selectedReceipt.pos_device_name || undefined,
            cashier_name: selectedReceipt.employee_name || cashier?.name || 'Cashier',
            customer_name: selectedReceipt.customer_name || 'Customer',
            dining_option: selectedReceipt.dining_option_name || undefined,
            items: selectedReceipt.items || [],
            subtotal: selectedReceipt.gross_amount || selectedReceipt.total_amount,
            discount_amount: selectedReceipt.discount_amount || 0,
            total_amount: selectedReceipt.total_amount,
            payments: selectedReceipt.payments || []
        };

        const kitchenOrderPayload = {
            id: selectedReceipt.id,
            ticket_name: selectedReceipt.ticket_name || `Ticket #${selectedReceipt.id}`,
            cashier_name: selectedReceipt.employee_name || cashier?.name,
            dining_option_name: selectedReceipt.dining_option_name || 'Dine in',
            items: selectedReceipt.items || []
        };

        const printResults = [];
        for (const pId of printerSelectModal.selectedPrinterIds) {
            try {
                const endpoint = isKitchen ? '/api/printers/print-kitchen' : '/api/printers/print-receipt';
                const bodyPayload = isKitchen ? {
                    branch_id: branchId || selectedReceipt.branch_id,
                    pos_device_id: devId,
                    printer_id: pId,
                    order: kitchenOrderPayload
                } : {
                    branch_id: branchId || selectedReceipt.branch_id,
                    pos_device_id: devId,
                    printer_id: pId,
                    receipt: receiptPayload
                };

                const res = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bodyPayload)
                });
                const data = await res.json();
                if (data.success) {
                    printResults.push({ id: pId, ok: true, name: data.printer });
                } else {
                    printResults.push({ id: pId, ok: false, error: data.error || 'Print failed' });
                }
            } catch (err) {
                printResults.push({ id: pId, ok: false, error: err.message });
            }
        }

        const allOk = printResults.every(r => r.ok);
        const someOk = printResults.some(r => r.ok);

        if (allOk) {
            const names = printResults.map(r => r.name).join(', ');
            setPrinterSelectModal(prev => ({ 
                ...prev, 
                status: 'success', 
                message: `Successfully printed on: ${names}` 
            }));
            setTimeout(() => {
                setPrinterSelectModal(prev => ({ ...prev, isOpen: false, status: 'idle' }));
            }, 1800);
        } else if (someOk) {
            const successNames = printResults.filter(r => r.ok).map(r => r.name).join(', ');
            const failedCount = printResults.filter(r => !r.ok).length;
            setPrinterSelectModal(prev => ({ 
                ...prev, 
                status: 'error', 
                message: `Printed on ${successNames}, but ${failedCount} printer(s) failed.` 
            }));
        } else {
            setPrinterSelectModal(prev => ({ 
                ...prev, 
                status: 'error', 
                message: printResults[0]?.error || 'Failed to print on selected printers' 
            }));
        }
    };

    // Refund Modal Open
    const openRefundModal = () => {
        if (!selectedReceipt) return;
        if (selectedReceipt.status === 'refunded') {
            alert('This order has already been fully refunded.');
            return;
        }
        const maxRefund = parseFloat(selectedReceipt.total_amount || 0) - parseFloat(selectedReceipt.refund_amount || 0);
        setRefundModal({
            isOpen: true,
            refundAmount: maxRefund.toFixed(2),
            reason: 'Customer Request',
            restockItems: true,
            isProcessing: false,
            error: '',
            successMsg: ''
        });
    };

    // Submit 100% functional refund
    const handleConfirmRefund = async () => {
        if (!selectedReceipt) return;
        const amountNum = parseFloat(refundModal.refundAmount);
        const maxRefund = parseFloat(selectedReceipt.total_amount || 0) - parseFloat(selectedReceipt.refund_amount || 0);

        if (isNaN(amountNum) || amountNum <= 0) {
            setRefundModal(prev => ({ ...prev, error: 'Please enter a valid refund amount.' }));
            return;
        }
        if (amountNum > (maxRefund + 0.01)) {
            setRefundModal(prev => ({ ...prev, error: `Maximum refundable amount is ₱${maxRefund.toFixed(2)}` }));
            return;
        }

        setRefundModal(prev => ({ ...prev, isProcessing: true, error: '', successMsg: '' }));
        try {
            const res = await fetch(`/api/orders/${selectedReceipt.id}/refund`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    refund_amount: amountNum,
                    reason: refundModal.reason || 'Customer refund',
                    shift_id: currentShift?.id || null,
                    restock_items: refundModal.restockItems
                })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setRefundModal(prev => ({ 
                    ...prev, 
                    isProcessing: false, 
                    successMsg: `Successfully refunded ₱${amountNum.toFixed(2)}!` 
                }));
                await fetchHistory();
                setTimeout(() => {
                    setRefundModal(prev => ({ ...prev, isOpen: false }));
                }, 1500);
            } else {
                setRefundModal(prev => ({ 
                    ...prev, 
                    isProcessing: false, 
                    error: data.error || 'Refund request failed' 
                }));
            }
        } catch (err) {
            setRefundModal(prev => ({ 
                ...prev, 
                isProcessing: false, 
                error: 'Server error: ' + err.message 
            }));
        }
    };

    // Open Modern Digital Receipt Modal
    const openSendReceiptModal = () => {
        setShowMenu(false);
        if (!selectedReceipt) return;
        setEmailReceiptModal({
            isOpen: true,
            email: selectedReceipt.customer_email || '',
            isSending: false,
            error: '',
            successMsg: ''
        });
    };

    // Confirm Send Receipt
    const handleSendReceiptSubmit = async (e) => {
        if (e) e.preventDefault();
        const trimmedEmail = emailReceiptModal.email.trim();
        if (!trimmedEmail || !trimmedEmail.includes('@')) {
            setEmailReceiptModal(prev => ({ ...prev, error: 'Please enter a valid email address.' }));
            return;
        }

        setEmailReceiptModal(prev => ({ ...prev, isSending: true, error: '', successMsg: '' }));
        try {
            const res = await fetch(`/api/orders/${selectedReceipt.id}/email`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: trimmedEmail })
            });
            const data = await res.json();
            if (res.ok && data.success) {
                setEmailReceiptModal(prev => ({ 
                    ...prev, 
                    isSending: false, 
                    successMsg: `Receipt sent to ${trimmedEmail}!` 
                }));
                setTimeout(() => {
                    setEmailReceiptModal(prev => ({ ...prev, isOpen: false }));
                }, 1600);
            } else {
                setEmailReceiptModal(prev => ({ 
                    ...prev, 
                    isSending: false, 
                    error: data.error || 'Failed to send receipt email' 
                }));
            }
        } catch (err) {
            setEmailReceiptModal(prev => ({ 
                ...prev, 
                isSending: false, 
                error: 'Network error: ' + err.message 
            }));
        }
    };
    // Filter & group receipts by date
    const groupedReceipts = useMemo(() => {
        const query = searchTerm.toLowerCase().trim();
        const filtered = receipts.filter(r => {
            if (!query) return true;
            const idStr = r.id?.toString() || '';
            const cust = (r.customer_name || '').toLowerCase();
            const total = (r.total_amount?.toString() || '');
            const emp = (r.employee_name || '').toLowerCase();
            return idStr.includes(query) || cust.includes(query) || total.includes(query) || emp.includes(query);
        });

        const groups = {};
        filtered.forEach(receipt => {
            const dateObj = new Date(receipt.created_at);
            const dateKey = isNaN(dateObj.getTime())
                ? 'Recent'
                : dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
            if (!groups[dateKey]) groups[dateKey] = [];
            groups[dateKey].push(receipt);
        });
        return groups;
    }, [receipts, searchTerm]);

    return (
        <div className="flex-1 flex h-full bg-charcoal-dark overflow-hidden">
            
            {/* Left Sidebar - Receipt List */}
            <div className={`w-full md:w-[350px] bg-charcoal border-r border-white/10 flex-col shrink-0 ${
                selectedReceiptId ? 'hidden md:flex' : 'flex'
            }`}>
                
                {/* Header */}
                <div className="h-16 px-4 flex items-center gap-2 border-b border-white/10 shrink-0">
                    {onBack && (
                        <button 
                            onClick={onBack} 
                            className="p-2 -ml-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                            title="Back to Sales"
                        >
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <button 
                        onClick={onMenuClick} 
                        className="p-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/5 cursor-pointer"
                        title="Open Menu"
                    >
                        <Menu size={22} />
                    </button>
                    <h2 className="text-white font-medium text-lg">Receipts</h2>
                </div>

                {/* Search */}
                <div className="p-4 border-b border-white/5 shrink-0">
                    <div className="relative flex items-center">
                        <Search size={18} className="absolute left-3 text-gray-500" />
                        <input 
                            type="text" 
                            placeholder="Search" 
                            value={searchTerm}
                            onChange={e => setSearchTerm(e.target.value)}
                            className="w-full bg-transparent text-white placeholder-gray-500 py-2 pl-10 pr-4 focus:outline-none text-sm"
                        />
                    </div>
                </div>

                {/* List */}
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {loading ? (
                        <div className="p-8 text-center text-gray-500 text-sm">Loading receipts...</div>
                    ) : Object.keys(groupedReceipts).length === 0 ? (
                        <div className="p-8 text-center text-gray-500 text-sm">No receipts found.</div>
                    ) : (
                        Object.keys(groupedReceipts).map(dateKey => (
                            <div key={dateKey}>
                                <div className="px-4 py-3 bg-charcoal-dark/50 border-y border-white/10 text-xs text-butterscotch font-bold tracking-widest uppercase">
                                    {dateKey}
                                </div>
                                <div className="flex flex-col">
                                    {groupedReceipts[dateKey].map(receipt => {
                                        const isSelected = receipt.id === selectedReceiptId;
                                        // Simple logic to guess icon: if any payment is 'card' or 'online', show card icon.
                                        const hasCard = receipt.payments?.some(p => p.payment_method !== 'cash');
                                        
                                        return (
                                            <button 
                                                key={receipt.id}
                                                onClick={() => setSelectedReceiptId(receipt.id)}
                                                className={`flex items-center px-4 py-4 border-b border-white/5 text-left transition-all ${
                                                    isSelected ? 'bg-white/10 border-l-4 border-l-butterscotch pl-3' : 'hover:bg-white/5 border-l-4 border-l-transparent'
                                                }`}
                                            >
                                                <div className="text-gray-400 mr-4 shrink-0">
                                                    {hasCard ? <CreditCard size={20} /> : <Banknote size={20} />}
                                                </div>
                                                <div className="flex-1 min-w-0">
                                                    <div className="text-white font-medium">{formatCurrency(receipt.total_amount)}</div>
                                                    <div className="text-gray-500 text-xs mt-0.5">{formatTime(receipt.created_at)}</div>
                                                </div>
                                                <div className="text-gray-400 text-sm shrink-0">
                                                    #{receipt.id.toString().padStart(4, '0')}
                                                </div>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* Right Side - Details */}
            <div className={`flex-1 flex-col relative glass-bg ${
                !selectedReceiptId ? 'hidden md:flex' : 'flex'
            }`}>
                {selectedReceipt ? (
                    <>
                        {/* Details Header */}
                        <div className="h-14 sm:h-16 px-3 sm:px-6 flex items-center justify-between border-b border-white/10 shrink-0 gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <button 
                                    onClick={() => setSelectedReceiptId(null)}
                                    className="md:hidden p-1.5 -ml-1 text-butterscotch hover:text-white rounded-full hover:bg-white/10 transition-colors shrink-0"
                                    title="Back to receipts"
                                >
                                    <ArrowLeft size={19} />
                                </button>
                                <span className="text-white font-bold text-base sm:text-lg truncate">#{selectedReceipt.id.toString().padStart(4, '0')}</span>
                            </div>
                            <div className="flex items-center gap-1.5 sm:gap-3 relative shrink-0">
                                <button 
                                    onClick={openPrinterSelect}
                                    className="px-2.5 sm:px-3 py-1.5 bg-butterscotch/10 hover:bg-butterscotch/20 text-butterscotch text-xs font-bold rounded-lg uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                                    title="Reprint Receipt"
                                >
                                    <Printer size={14} />
                                    <span className="hidden sm:inline">Reprint Receipt</span>
                                    <span className="sm:hidden text-[11px]">Reprint</span>
                                </button>

                                <button 
                                    onClick={openRefundModal}
                                    className="px-2.5 sm:px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 hover:text-rose-300 text-xs font-bold rounded-lg uppercase tracking-wider flex items-center gap-1.5 transition-colors cursor-pointer"
                                    title="Refund this transaction"
                                >
                                    <RotateCcw size={14} />
                                    <span className="text-[11px] sm:text-xs">Refund</span>
                                </button>
                                <button 
                                    onClick={() => setShowMenu(!showMenu)}
                                    className="p-1.5 text-gray-400 hover:text-white transition-colors rounded-full"
                                >
                                    <MoreVertical size={18} />
                                </button>

                                {/* Dropdown Menu */}
                                {showMenu && (
                                    <div className="absolute top-12 right-0 bg-charcoal border border-white/10 rounded-lg shadow-2xl z-10 w-56 overflow-hidden">
                                        <button 
                                            onClick={() => openPrinterSelect('kitchen')}
                                            className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:text-butterscotch hover:bg-white/5 transition-colors flex items-center gap-3 cursor-pointer"
                                        >
                                            <Printer size={16} />
                                            Print Kitchen Ticket
                                        </button>
                                        <button 
                                            onClick={openSendReceiptModal}
                                            className="w-full text-left px-4 py-3 text-sm text-gray-300 hover:text-butterscotch hover:bg-white/5 transition-colors flex items-center gap-3 cursor-pointer"
                                        >
                                            <Mail size={16} />
                                            Send receipt (Email)
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Details Body */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar flex justify-center p-8">
                            
                            {/* Receipt Card */}
                            <div className="w-full max-w-lg glass-card rounded-xl flex flex-col p-8 h-fit">
                                
                                {/* Amount Header */}
                                <div className="text-center mb-8 border-b border-white/10 pb-8">
                                    <div className="text-4xl font-semibold text-white mb-2 tracking-tight flex justify-center">
                                        <span className="mr-1">₱</span>{parseFloat(selectedReceipt.total_amount).toFixed(2)}
                                    </div>
                                    <div className="flex items-center justify-center gap-2">
                                        <span className="text-gray-400 text-sm">Total</span>
                                        {selectedReceipt.status === 'refunded' ? (
                                            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-rose-500/20 text-rose-400 border border-rose-500/30">
                                                Refunded
                                            </span>
                                        ) : parseFloat(selectedReceipt.refund_amount || 0) > 0 ? (
                                            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-400 border border-amber-500/30">
                                                Partially Refunded
                                            </span>
                                        ) : (
                                            <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                                                Paid
                                            </span>
                                        )}
                                    </div>
                                </div>

                                {/* Info Block */}
                                <div className="mb-6 space-y-2 text-gray-300 text-sm">
                                    <p><span className="text-gray-400">Employee:</span> {selectedReceipt.employee_name || 'Owner'}</p>
                                    <p><span className="text-gray-400">Branch:</span> {selectedReceipt.branch_name || 'Main Branch'}</p>
                                    <p><span className="text-gray-400">POS Device:</span> {selectedReceipt.pos_device_name || 'Counter POS'}</p>
                                    {selectedReceipt.customer_name && <p><span className="text-gray-400">Customer:</span> {selectedReceipt.customer_name}</p>}
                                </div>

                                <div className="h-px bg-white/10 mb-6 w-full" />

                                {/* Dining Option */}
                                <div className="font-medium text-white mb-4">
                                    {selectedReceipt.dining_option_name || 'Dine in'}
                                </div>

                                {/* Items List */}
                                <div className="space-y-4 mb-6">
                                    {selectedReceipt.items?.map((item, idx) => (
                                        <div key={idx} className="flex justify-between items-start text-sm">
                                            <div className="text-white">
                                                <p className="mb-1">{item.name}</p>
                                                <p className="text-gray-400 text-xs">{item.quantity} x {formatCurrency(item.price)}</p>
                                            </div>
                                            <div className="text-white font-medium">
                                                {formatCurrency(item.quantity * item.price)}
                                            </div>
                                        </div>
                                    ))}
                                </div>

                                <div className="h-px bg-white/10 mb-6 w-full" />

                                {/* Totals Block */}
                                <div className="space-y-3 mb-6">
                                    {parseFloat(selectedReceipt.discount_amount || 0) > 0 && (
                                        <div className="flex justify-between items-center text-sm font-medium">
                                            <span className="text-white">Discount {selectedReceipt.discount_name ? `(${selectedReceipt.discount_name})` : ''}</span>
                                            <span className="text-butterscotch">-{formatCurrency(selectedReceipt.discount_amount)}</span>
                                        </div>
                                    )}
                                    {parseFloat(selectedReceipt.refund_amount || 0) > 0 && (
                                        <div className="flex justify-between items-center text-sm font-medium">
                                            <span className="text-rose-400">Refunded</span>
                                            <span className="text-rose-400">-{formatCurrency(selectedReceipt.refund_amount)}</span>
                                        </div>
                                    )}
                                    <div className="flex justify-between items-center font-bold text-base mb-2">
                                        <span className="text-white">Total</span>
                                        <span className="text-white">{formatCurrency(selectedReceipt.total_amount)}</span>
                                    </div>
                                    
                                    {/* Payment Methods */}
                                    {selectedReceipt.payments?.map((payment, idx) => (
                                        <div key={idx} className="flex justify-between items-center text-sm text-gray-300">
                                            <span className="capitalize">{payment.payment_method === 'online_payment' ? 'Online Payment' : payment.payment_method}</span>
                                            <span>{formatCurrency(payment.amount_paid)}</span>
                                        </div>
                                    ))}
                                </div>

                                <div className="h-px bg-white/10 mb-6 w-full" />

                                {/* Footer */}
                                <div className="flex justify-between items-center text-xs text-gray-500">
                                    <span>{formatDateTime(selectedReceipt.created_at)}</span>
                                    <span>#{selectedReceipt.id.toString().padStart(4, '0')}</span>
                                </div>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-500">
                        <p>No receipt selected.</p>
                    </div>
                )}
            </div>
            
            {/* Overlay to close menu when clicking outside */}
            {showMenu && (
                <div 
                    className="absolute inset-0 z-0" 
                    onClick={() => setShowMenu(false)}
                />
            )}

            {/* Tablet Multi-Printer Selection & Live Status Modal */}
            {printerSelectModal.isOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fade-in" onClick={() => printerSelectModal.status !== 'printing' && setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))}>
                    <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between pb-3 border-b border-white/10">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-butterscotch/10 flex items-center justify-center text-butterscotch border border-butterscotch/20">
                                    <Printer size={20} />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white tracking-wide">
                                        {printerSelectModal.mode === 'kitchen' ? 'Select Kitchen Printers' : 'Select Printers to Reprint'}
                                    </h3>
                                    <p className="text-xs text-gray-400">
                                        {printerSelectModal.mode === 'kitchen'
                                            ? `Select printers for Kitchen Ticket #${String(selectedReceipt?.id).padStart(4, '0')}`
                                            : `Can select multiple printers for Receipt #${String(selectedReceipt?.id).padStart(4, '0')}`}
                                    </p>
                                </div>
                            </div>
                            <button 
                                disabled={printerSelectModal.status === 'printing'}
                                onClick={() => setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))} 
                                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 disabled:opacity-30"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {printerSelectModal.loading ? (
                            <div className="py-12 flex flex-col items-center justify-center gap-3 text-gray-400">
                                <Loader2 size={26} className="animate-spin text-butterscotch" />
                                <span className="text-xs">Finding available printers...</span>
                            </div>
                        ) : printerSelectModal.printers.length === 0 ? (
                            <div className="py-8 text-center text-gray-400 space-y-2">
                                <AlertCircle size={32} className="mx-auto text-amber-400" />
                                <p className="text-sm font-medium text-white">No Printers Found</p>
                                <p className="text-xs text-gray-400 max-w-xs mx-auto">No active thermal printers found for this POS device or branch.</p>
                            </div>
                        ) : (
                            <div className="space-y-2.5 max-h-72 overflow-y-auto custom-scrollbar">
                                <div className="flex items-center justify-between text-xs text-gray-400 pb-1">
                                    <span>Tap to toggle multiple printers:</span>
                                    <span className="text-butterscotch font-semibold">{printerSelectModal.selectedPrinterIds.length} selected</span>
                                </div>
                                {printerSelectModal.printers.map(p => {
                                    const isSelected = printerSelectModal.selectedPrinterIds.includes(p.id);
                                    return (
                                        <div
                                            key={p.id}
                                            onClick={() => printerSelectModal.status !== 'printing' && togglePrinterSelection(p.id)}
                                            className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                                                isSelected 
                                                    ? 'bg-butterscotch/15 border-butterscotch/50 shadow-md shadow-butterscotch/5' 
                                                    : 'bg-black/30 border-white/5 hover:border-white/20 hover:bg-white/5'
                                            }`}
                                        >
                                            <div className="space-y-0.5">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-semibold text-sm text-white">{p.name}</span>
                                                    <span className={`text-[10px] px-2 py-0.5 rounded-full uppercase font-bold tracking-wider ${
                                                        p.type === 'counter' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                                                    }`}>
                                                        {p.type}
                                                    </span>
                                                </div>
                                                <div className="text-xs text-gray-400 flex items-center gap-3">
                                                    <span>IP: {p.ip_address}:{p.port || 9100}</span>
                                                    <span>Width: {p.paper_width || '58mm'}</span>
                                                    {p.pos_device_name && <span className="text-butterscotch">Device: {p.pos_device_name}</span>}
                                                </div>
                                            </div>
                                            <div className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors ${
                                                isSelected ? 'border-butterscotch bg-butterscotch text-charcoal' : 'border-white/20 bg-charcoal-dark'
                                            }`}>
                                                {isSelected && <Check size={14} strokeWidth={3} />}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Status Feedback Banner */}
                        {printerSelectModal.status !== 'idle' && (
                            <div className={`p-3 rounded-xl border text-xs flex items-center gap-2.5 animate-fade-in ${
                                printerSelectModal.status === 'printing' ? 'bg-butterscotch/10 border-butterscotch/30 text-butterscotch' :
                                printerSelectModal.status === 'success' ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' :
                                'bg-rose-500/10 border-rose-500/30 text-rose-400'
                            }`}>
                                {printerSelectModal.status === 'printing' && <Loader2 size={16} className="animate-spin shrink-0" />}
                                {printerSelectModal.status === 'success' && <CheckCircle2 size={16} className="shrink-0" />}
                                {printerSelectModal.status === 'error' && <AlertCircle size={16} className="shrink-0" />}
                                <span className="font-medium leading-relaxed">{printerSelectModal.message}</span>
                            </div>
                        )}

                        <div className="pt-3 border-t border-white/10 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                disabled={printerSelectModal.status === 'printing'}
                                onClick={() => setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))}
                                className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white rounded-lg hover:bg-white/5 disabled:opacity-40"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={printerSelectModal.selectedPrinterIds.length === 0 || printerSelectModal.loading || printerSelectModal.status === 'printing'}
                                onClick={confirmPrintMulti}
                                className="px-5 py-2.5 bg-butterscotch hover:bg-butterscotch/90 text-charcoal-dark font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-lg shadow-butterscotch/20 disabled:opacity-40 cursor-pointer active:scale-95"
                            >
                                {printerSelectModal.status === 'printing' ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Printing ({printerSelectModal.selectedPrinterIds.length})...
                                    </>
                                ) : (
                                    <>
                                        <Printer size={14} />
                                        Print {printerSelectModal.mode === 'kitchen' ? 'Kitchen Ticket' : 'Receipt'} ({printerSelectModal.selectedPrinterIds.length})
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* 100% Fully Functional Refund Modal */}
            {refundModal.isOpen && selectedReceipt && (
                <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fade-in" onClick={() => !refundModal.isProcessing && setRefundModal(prev => ({ ...prev, isOpen: false }))}>
                    <div className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between pb-3 border-b border-white/10">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-rose-500/10 flex items-center justify-center text-rose-400 border border-rose-500/20">
                                    <RotateCcw size={20} />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white tracking-wide">Process Refund</h3>
                                    <p className="text-xs text-gray-400">Order #{String(selectedReceipt.id).padStart(4, '0')} &bull; Max refundable: {formatCurrency(parseFloat(selectedReceipt.total_amount || 0) - parseFloat(selectedReceipt.refund_amount || 0))}</p>
                                </div>
                            </div>
                            <button 
                                disabled={refundModal.isProcessing}
                                onClick={() => setRefundModal(prev => ({ ...prev, isOpen: false }))} 
                                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 disabled:opacity-30"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div className="space-y-4 text-sm">
                            <div>
                                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                                    Refund Amount (₱)
                                </label>
                                <div className="relative flex items-center">
                                    <span className="absolute left-3.5 text-gray-400 font-bold">₱</span>
                                    <input 
                                        type="number"
                                        step="0.01"
                                        value={refundModal.refundAmount}
                                        onChange={e => setRefundModal(prev => ({ ...prev, refundAmount: e.target.value }))}
                                        disabled={refundModal.isProcessing}
                                        className="w-full bg-black/30 border border-white/10 rounded-xl py-2.5 pl-8 pr-4 text-white font-bold text-lg focus:outline-none focus:border-butterscotch"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-1.5">
                                    Reason for Refund
                                </label>
                                <select
                                    value={refundModal.reason}
                                    onChange={e => setRefundModal(prev => ({ ...prev, reason: e.target.value }))}
                                    disabled={refundModal.isProcessing}
                                    className="w-full bg-black/30 border border-white/10 rounded-xl p-2.5 text-white text-sm focus:outline-none focus:border-butterscotch cursor-pointer"
                                >
                                    <option value="Customer Request">Customer Request / Changed Mind</option>
                                    <option value="Wrong Item Served">Wrong Item Served</option>
                                    <option value="Quality Issue">Food Quality Issue</option>
                                    <option value="Cashier Entry Mistake">Cashier / POS Mistake</option>
                                    <option value="Other">Other Reason</option>
                                </select>
                            </div>

                            <label className="flex items-center gap-3 p-3 bg-white/5 rounded-xl border border-white/5 cursor-pointer hover:bg-white/10 transition-colors">
                                <input 
                                    type="checkbox"
                                    checked={refundModal.restockItems}
                                    onChange={e => setRefundModal(prev => ({ ...prev, restockItems: e.target.checked }))}
                                    disabled={refundModal.isProcessing}
                                    className="w-4 h-4 accent-butterscotch rounded cursor-pointer"
                                />
                                <div className="text-xs">
                                    <span className="font-semibold text-white block">Restock items to inventory</span>
                                    <span className="text-gray-400">Automatically returns quantities back to product stock & logs history</span>
                                </div>
                            </label>
                        </div>

                        {refundModal.error && (
                            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                                <AlertTriangle size={14} className="shrink-0" />
                                <span>{refundModal.error}</span>
                            </div>
                        )}

                        {refundModal.successMsg && (
                            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
                                <CheckCircle2 size={14} className="shrink-0" />
                                <span>{refundModal.successMsg}</span>
                            </div>
                        )}

                        <div className="pt-2 border-t border-white/10 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                disabled={refundModal.isProcessing}
                                onClick={() => setRefundModal(prev => ({ ...prev, isOpen: false }))}
                                className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white rounded-lg hover:bg-white/5 disabled:opacity-40"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={refundModal.isProcessing || !refundModal.refundAmount}
                                onClick={handleConfirmRefund}
                                className="px-5 py-2.5 bg-rose-500 hover:bg-rose-600 text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-lg shadow-rose-500/20 disabled:opacity-40 cursor-pointer active:scale-95"
                            >
                                {refundModal.isProcessing ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Processing Refund...
                                    </>
                                ) : (
                                    <>
                                        <RotateCcw size={14} />
                                        Confirm Refund (₱{parseFloat(refundModal.refundAmount || 0).toFixed(2)})
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Modern Send Digital Receipt Modal */}
            {emailReceiptModal.isOpen && selectedReceipt && (
                <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-[200] flex items-center justify-center p-4 animate-fade-in" onClick={() => !emailReceiptModal.isSending && setEmailReceiptModal(prev => ({ ...prev, isOpen: false }))}>
                    <form onSubmit={handleSendReceiptSubmit} className="bg-charcoal border border-white/10 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between pb-3 border-b border-white/10">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-butterscotch/10 flex items-center justify-center text-butterscotch border border-butterscotch/20">
                                    <Mail size={20} />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white tracking-wide">Email Digital Receipt</h3>
                                    <p className="text-xs text-gray-400">Send official receipt for Order #{String(selectedReceipt.id).padStart(4, '0')}</p>
                                </div>
                            </div>
                            <button 
                                type="button"
                                disabled={emailReceiptModal.isSending}
                                onClick={() => setEmailReceiptModal(prev => ({ ...prev, isOpen: false }))} 
                                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 disabled:opacity-30"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                                Customer Email Address
                            </label>
                            <div className="relative flex items-center">
                                <Mail size={16} className="absolute left-3.5 text-gray-500" />
                                <input 
                                    type="email"
                                    required
                                    placeholder="customer@example.com"
                                    value={emailReceiptModal.email}
                                    onChange={e => setEmailReceiptModal(prev => ({ ...prev, email: e.target.value }))}
                                    disabled={emailReceiptModal.isSending}
                                    className="w-full bg-black/30 border border-white/10 rounded-xl py-3 pl-10 pr-4 text-white text-sm focus:outline-none focus:border-butterscotch placeholder-gray-600"
                                />
                            </div>
                        </div>

                        {emailReceiptModal.error && (
                            <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-xs text-rose-400 flex items-center gap-2">
                                <AlertTriangle size={14} className="shrink-0" />
                                <span>{emailReceiptModal.error}</span>
                            </div>
                        )}

                        {emailReceiptModal.successMsg && (
                            <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-xs text-emerald-400 flex items-center gap-2">
                                <CheckCircle2 size={14} className="shrink-0" />
                                <span>{emailReceiptModal.successMsg}</span>
                            </div>
                        )}

                        <div className="pt-2 border-t border-white/10 flex items-center justify-end gap-3">
                            <button
                                type="button"
                                disabled={emailReceiptModal.isSending}
                                onClick={() => setEmailReceiptModal(prev => ({ ...prev, isOpen: false }))}
                                className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white rounded-lg hover:bg-white/5 disabled:opacity-40"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={emailReceiptModal.isSending || !emailReceiptModal.email}
                                className="px-5 py-2.5 bg-butterscotch hover:bg-butterscotch/90 text-charcoal-dark font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-lg shadow-butterscotch/20 disabled:opacity-40 cursor-pointer active:scale-95"
                            >
                                {emailReceiptModal.isSending ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        Sending Receipt...
                                    </>
                                ) : (
                                    <>
                                        <Send size={14} />
                                        Send Receipt
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}
