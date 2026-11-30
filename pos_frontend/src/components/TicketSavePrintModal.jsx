import React, { useState } from 'react';
import { Printer, CheckCircle2, AlertCircle, RefreshCw, X, ArrowRight, Loader2 } from 'lucide-react';

export default function TicketSavePrintModal({
    isOpen,
    onClose,
    ticketDetails, // { order, receipt, branch_id, pos_device_id }
    initialStatus = { kitchen: 'printing', counter: 'printing', kitchenError: '', counterError: '' }
}) {
    const [kitchenStatus, setKitchenStatus] = useState(initialStatus.kitchen); // 'printing' | 'printed' | 'failed' | 'skipped'
    const [kitchenError, setKitchenError] = useState(initialStatus.kitchenError || '');
    const [counterStatus, setCounterStatus] = useState(initialStatus.counter); // 'printing' | 'printed' | 'failed' | 'skipped'
    const [counterError, setCounterError] = useState(initialStatus.counterError || '');
    const [isRetryingKitchen, setIsRetryingKitchen] = useState(false);
    const [isRetryingCounter, setIsRetryingCounter] = useState(false);

    // Sync whenever modal opens with new status
    React.useEffect(() => {
        if (isOpen) {
            setKitchenStatus(initialStatus.kitchen);
            setKitchenError(initialStatus.kitchenError || '');
            setCounterStatus(initialStatus.counter);
            setCounterError(initialStatus.counterError || '');
        }
    }, [isOpen, initialStatus]);

    if (!isOpen) return null;

    const handleReprint = async (type) => {
        if (type === 'kitchen') {
            setIsRetryingKitchen(true);
            setKitchenStatus('printing');
            setKitchenError('');
            try {
                const res = await fetch('/api/printers/print-kitchen', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        order: ticketDetails?.order,
                        branch_id: ticketDetails?.branch_id,
                        pos_device_id: ticketDetails?.pos_device_id
                    })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    setKitchenStatus('printed');
                } else {
                    setKitchenStatus('failed');
                    setKitchenError(data.error || 'Connection failed or timeout');
                }
            } catch (err) {
                setKitchenStatus('failed');
                setKitchenError(err.message || 'Network unreachable');
            } finally {
                setIsRetryingKitchen(false);
            }
        } else if (type === 'counter') {
            setIsRetryingCounter(true);
            setCounterStatus('printing');
            setCounterError('');
            try {
                const res = await fetch('/api/printers/print-receipt', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        receipt: ticketDetails?.receipt,
                        branch_id: ticketDetails?.branch_id,
                        pos_device_id: ticketDetails?.pos_device_id
                    })
                });
                const data = await res.json();
                if (res.ok && data.success) {
                    setCounterStatus('printed');
                } else {
                    setCounterStatus('failed');
                    setCounterError(data.error || 'Connection failed or timeout');
                }
            } catch (err) {
                setCounterStatus('failed');
                setCounterError(err.message || 'Network unreachable');
            } finally {
                setIsRetryingCounter(false);
            }
        }
    };

    const isAllDoneOrHandled = 
        kitchenStatus !== 'printing' && counterStatus !== 'printing';

    const hasAnyError = kitchenStatus === 'failed' || counterStatus === 'failed';

    return (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 select-none">
            <div className="bg-[#181818] border border-white/10 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200">
                {/* Header */}
                <div className="p-5 border-b border-white/10 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                            <Printer size={22} />
                        </div>
                        <div>
                            <h3 className="text-white font-bold text-base tracking-wide">
                                Ticket Saved Successfully
                            </h3>
                            <p className="text-gray-400 text-xs">
                                Verification & Print Dispatch Status
                            </p>
                        </div>
                    </div>
                    <button 
                        onClick={onClose}
                        className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
                        title="Close"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Content Body */}
                <div className="p-6 space-y-4">
                    {/* Kitchen Printer Box */}
                    <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <span className="text-sm font-semibold text-gray-200">Kitchen Printer</span>
                                <span className="text-[11px] px-2 py-0.5 rounded bg-white/5 text-gray-400 border border-white/5 uppercase">Order Ticket</span>
                            </div>

                            {/* Status badge */}
                            {kitchenStatus === 'printing' && (
                                <span className="flex items-center gap-1.5 text-xs text-butterscotch font-medium">
                                    <Loader2 size={14} className="animate-spin" />
                                    Printing...
                                </span>
                            )}
                            {kitchenStatus === 'printed' && (
                                <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                                    <CheckCircle2 size={15} />
                                    Printed
                                </span>
                            )}
                            {kitchenStatus === 'failed' && (
                                <span className="flex items-center gap-1.5 text-xs text-red-400 font-medium">
                                    <AlertCircle size={15} />
                                    Failed Print
                                </span>
                            )}
                            {kitchenStatus === 'skipped' && (
                                <span className="text-xs text-gray-500 font-medium">
                                    Not Configured
                                </span>
                            )}
                        </div>

                        {/* Error message & Reprint */}
                        {kitchenStatus === 'failed' && (
                            <div className="mt-1 pt-2 border-t border-white/5 flex items-center justify-between gap-2">
                                <p className="text-xs text-red-300 line-clamp-2 leading-tight">
                                    {kitchenError || 'Device offline, unconfigured or port error'}
                                </p>
                                <button
                                    onClick={() => handleReprint('kitchen')}
                                    disabled={isRetryingKitchen}
                                    className="shrink-0 flex items-center gap-1.5 px-3 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold rounded-lg border border-red-500/30 transition-colors"
                                >
                                    <RefreshCw size={12} className={isRetryingKitchen ? 'animate-spin' : ''} />
                                    Reprint
                                </button>
                            </div>
                        )}
                    </div>

                    {/* Counter Printer Box */}
                    <div className="bg-white/5 border border-white/10 rounded-xl p-4 flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                                <span className="text-sm font-semibold text-gray-200">Counter Printer</span>
                                <span className="text-[11px] px-2 py-0.5 rounded bg-white/5 text-gray-400 border border-white/5 uppercase">Cashier Copy</span>
                            </div>

                            {/* Status badge */}
                            {counterStatus === 'printing' && (
                                <span className="flex items-center gap-1.5 text-xs text-butterscotch font-medium">
                                    <Loader2 size={14} className="animate-spin" />
                                    Printing...
                                </span>
                            )}
                            {counterStatus === 'printed' && (
                                <span className="flex items-center gap-1.5 text-xs text-emerald-400 font-medium">
                                    <CheckCircle2 size={15} />
                                    Printed
                                </span>
                            )}
                            {counterStatus === 'failed' && (
                                <span className="flex items-center gap-1.5 text-xs text-red-400 font-medium">
                                    <AlertCircle size={15} />
                                    Failed Print
                                </span>
                            )}
                            {counterStatus === 'skipped' && (
                                <span className="text-xs text-gray-500 font-medium">
                                    Not Configured
                                </span>
                            )}
                        </div>

                        {/* Error message & Reprint */}
                        {counterStatus === 'failed' && (
                            <div className="mt-1 pt-2 border-t border-white/5 flex items-center justify-between gap-2">
                                <p className="text-xs text-red-300 line-clamp-2 leading-tight">
                                    {counterError || 'Device offline, unconfigured or port error'}
                                </p>
                                <button
                                    onClick={() => handleReprint('counter')}
                                    disabled={isRetryingCounter}
                                    className="shrink-0 flex items-center gap-1.5 px-3 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-semibold rounded-lg border border-red-500/30 transition-colors"
                                >
                                    <RefreshCw size={12} className={isRetryingCounter ? 'animate-spin' : ''} />
                                    Reprint
                                </button>
                            </div>
                        )}
                    </div>

                    {hasAnyError && (
                        <p className="text-xs text-gray-400 text-center">
                            Printing was unsuccessful on one or more printers, but you may safely continue serving customers.
                        </p>
                    )}
                </div>

                {/* Footer / Continue button */}
                <div className="p-4 bg-black/40 border-t border-white/10 flex items-center justify-end gap-3">
                    <button
                        onClick={onClose}
                        className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-butterscotch hover:bg-butterscotch-dark text-charcoal font-bold text-sm rounded-xl transition-all shadow-lg shadow-butterscotch/20 active:scale-[0.98]"
                    >
                        <span>Continue</span>
                        <ArrowRight size={16} />
                    </button>
                </div>
            </div>
        </div>
    );
}
