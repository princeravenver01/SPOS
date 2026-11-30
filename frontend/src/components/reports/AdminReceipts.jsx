import React, { useState, useEffect } from 'react';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight, 
    User,
    Receipt,
    ReceiptText,
    Undo2,
    Search,
    X,
    Printer,
    Loader2,
    Check,
    AlertCircle
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminReceipts() {
    const [salesData, setSalesData] = useState([]);
    const [summary, setSummary] = useState({
        allReceipts: 0,
        salesCount: 0,
        refundsCount: 0
    });
    const [loading, setLoading] = useState(true);
    const [hasData, setHasData] = useState(false);
    
    // Default date range: Past 30 days
    const today = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(today.getDate() - 30);
    
    const [startDate, setStartDate] = useState(toManilaDateInput(thirtyDaysAgo));
    const [endDate, setEndDate] = useState(toManilaDateInput(today));
    const [employeeId, setEmployeeId] = useState('all');
    const [branchId, setBranchId] = useState('all');
    
    const [employees, setEmployees] = useState([]);
    const [selectedReceipt, setSelectedReceipt] = useState(null);
    const [receiptLoading, setReceiptLoading] = useState(false);
    const [printState, setPrintState] = useState(null);
    const [printerSelectModal, setPrinterSelectModal] = useState({ isOpen: false, printers: [], loading: false, selectedPrinterId: null });

    const openPrinterSelect = async () => {
        if (!selectedReceipt) return;
        setPrinterSelectModal({ isOpen: true, printers: [], loading: true, selectedPrinterId: null });
        try {
            const bId = selectedReceipt.branch_id || '';
            const devId = selectedReceipt.pos_device_id || '';
            const res = await fetch(`/api/printers?branch_id=${bId}`);
            let list = [];
            if (res.ok) {
                list = await res.json();
            }
            // If branch filter returns empty, get all active printers
            if (list.length === 0) {
                const fallbackRes = await fetch('/api/printers');
                if (fallbackRes.ok) list = await fallbackRes.json();
            }
            const defaultPrinter = list.find(p => p.type === 'counter') || list[0] || null;
            setPrinterSelectModal({
                isOpen: true,
                printers: list,
                loading: false,
                selectedPrinterId: defaultPrinter ? defaultPrinter.id : null
            });
        } catch (e) {
            console.error('Failed to load printers:', e);
            setPrinterSelectModal({ isOpen: true, printers: [], loading: false, selectedPrinterId: null });
        }
    };

    const confirmReprint = async (printerId) => {
        const r = selectedReceipt;
        setPrinterSelectModal(prev => ({ ...prev, isOpen: false }));
        setPrintState({ type: 'loading', msg: 'Sending to printer...' });
        try {
            const res = await fetch('/api/printers/print-receipt', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    branch_id: r.branch_id,
                    pos_device_id: r.pos_device_id,
                    printer_id: printerId || null,
                    receipt: {
                        orderId: r.id,
                        is_reprint: true,
                        created_at: r.created_at,
                        receipt_number: `POS-${r.id}`,
                        store_name: r.branch_name,
                        branch_address: r.branch_address || '',
                        pos_device_name: r.pos_device_name || undefined,
                        cashier_name: r.employee_name,
                        customer_name: r.customer_name || 'Walk-in Guest',
                        dining_option: r.dining_option_name || undefined,
                        items: r.items.map(i => ({
                            name: i.name,
                            quantity: parseFloat(i.quantity),
                            price: parseFloat(i.price_at_time),
                            comment: i.notes || undefined,
                            customization: i.customization || undefined
                        })),
                        subtotal: r.gross_amount,
                        discount_amount: r.discount_amount,
                        total_amount: r.total_amount,
                        payments: r.payments.map(p => ({ method: p.payment_method, amount: p.amount_paid }))
                    }
                })
            });
            const data = await res.json();
            if (data.success) setPrintState({ type: 'success', msg: `Reprinted on ${data.printer}` });
            else setPrintState({ type: 'error', msg: data.error || 'Print failed' });
        } catch (e) {
            setPrintState({ type: 'error', msg: 'Failed to reach printer: ' + e.message });
        }
    };

    const openReceipt = async (id) => {
        setReceiptLoading(true);
        setPrintState(null);
        setSelectedReceipt({ id });
        try {
            const res = await fetch(`/api/reports/receipts/${id}`);
            const data = await res.json();
            if (data.success) setSelectedReceipt(data.receipt);
            else setSelectedReceipt(null);
        } catch (e) {
            console.error('Failed to load receipt', e);
            setSelectedReceipt(null);
        } finally {
            setReceiptLoading(false);
        }
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchReceipts();
    }, [startDate, endDate, employeeId, branchId]);

    const fetchEmployees = async () => {
        try {
            const response = await fetch('/api/employees');
            const data = await response.json();
            setEmployees(data);
        } catch (error) {
            console.error("Failed to fetch employees", error);
        }
    };

    const fetchReceipts = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/receipts', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                    setSummary(data.summary || {
                        allReceipts: 0,
                        salesCount: 0,
                        refundsCount: 0
                    });
                }
            }
        } catch (error) {
            console.error("Failed to fetch receipts", error);
        } finally {
            setLoading(false);
        }
    };

    const formatCurrency = (value) => {
        return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value || 0);
    };
    
    const formatDateTime = (dateString) => {
        const d = new Date(dateString);
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };

    const handleDateShift = (direction) => {
        const start = new Date(startDate);
        const end = new Date(endDate);
        const diffTime = Math.abs(end - start);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;

        if (direction === 'prev') {
            start.setDate(start.getDate() - diffDays);
            end.setDate(end.getDate() - diffDays);
        } else {
            start.setDate(start.getDate() + diffDays);
            end.setDate(end.getDate() + diffDays);
        }

        setStartDate(toManilaDateInput(start));
        setEndDate(toManilaDateInput(end));
    };

    return (
        <AdminLayout>
            <div className="flex flex-col space-y-6 max-w-7xl mx-auto pb-10">
                {/* Top Controls */}
                <div className="flex items-center gap-4 bg-white/5 p-4 rounded-xl border border-white/10 backdrop-blur-md">
                    <ReportBranchFilter value={branchId} onChange={setBranchId} />
                    <div className="flex items-center bg-charcoal rounded-lg border border-charcoal-light overflow-hidden">
                        <button 
                            onClick={() => handleDateShift('prev')}
                            className="px-3 py-2 text-gray-400 hover:text-white hover:bg-charcoal-light transition-colors"
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <div className="flex items-center gap-2 px-4 py-2 border-x border-charcoal-light cursor-pointer hover:bg-charcoal-light/50 transition-colors">
                            <Calendar size={16} className="text-gray-400" />
                            <input 
                                type="date" 
                                className="bg-transparent text-sm text-white focus:outline-none"
                                value={startDate}
                                onChange={(e) => setStartDate(e.target.value)}
                            />
                            <span className="text-gray-500">-</span>
                            <input 
                                type="date" 
                                className="bg-transparent text-sm text-white focus:outline-none"
                                value={endDate}
                                onChange={(e) => setEndDate(e.target.value)}
                            />
                        </div>
                        <button 
                            onClick={() => handleDateShift('next')}
                            className="px-3 py-2 text-gray-400 hover:text-white hover:bg-charcoal-light transition-colors"
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>

                    <div className="flex items-center gap-2 bg-charcoal rounded-lg border border-charcoal-light px-4 py-2">
                        <User size={16} className="text-gray-400" />
                        <select 
                            className="bg-transparent text-sm text-white focus:outline-none cursor-pointer"
                            value={employeeId}
                            onChange={(e) => setEmployeeId(e.target.value)}
                        >
                            <option value="all">All employees</option>
                            {employees.map(emp => (
                                <option key={emp.id} value={emp.id}>{emp.name}</option>
                            ))}
                        </select>
                    </div>
                </div>

                {/* Summary Ribbon */}
                <div className="grid grid-cols-3 gap-6">
                    <div className="glass-panel p-6 rounded-xl flex items-center gap-4 relative overflow-hidden">
                        <div className="w-14 h-14 rounded-full bg-charcoal-light border border-white/10 flex items-center justify-center text-gray-400 z-10">
                            <Receipt size={28} />
                        </div>
                        <div className="z-10">
                            <h4 className="text-sm text-gray-400 mb-1">All receipts</h4>
                            <p className="text-3xl font-bold text-white">{summary.allReceipts}</p>
                        </div>
                        {/* Decorative background circle */}
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-32 h-32 bg-white/5 rounded-full blur-2xl -z-0"></div>
                    </div>
                    
                    <div className="glass-panel p-6 rounded-xl flex items-center gap-4 relative overflow-hidden">
                        <div className="w-14 h-14 rounded-full bg-[#34A853] flex items-center justify-center text-white z-10 shadow-lg shadow-[#34A853]/20">
                            <ReceiptText size={28} />
                        </div>
                        <div className="z-10">
                            <h4 className="text-sm text-gray-400 mb-1">Sales</h4>
                            <p className="text-3xl font-bold text-white">{summary.salesCount}</p>
                        </div>
                        {/* Decorative background circle */}
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-32 h-32 bg-[#34A853]/10 rounded-full blur-2xl -z-0"></div>
                    </div>
                    
                    <div className="glass-panel p-6 rounded-xl flex items-center gap-4 relative overflow-hidden">
                        <div className="w-14 h-14 rounded-full bg-[#EA4335] flex items-center justify-center text-white z-10 shadow-lg shadow-[#EA4335]/20">
                            <Undo2 size={28} />
                        </div>
                        <div className="z-10">
                            <h4 className="text-sm text-gray-400 mb-1">Refunds</h4>
                            <p className="text-3xl font-bold text-white">{summary.refundsCount}</p>
                        </div>
                        {/* Decorative background circle */}
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-32 h-32 bg-[#EA4335]/10 rounded-full blur-2xl -z-0"></div>
                    </div>
                </div>

                {/* Data Table */}
                <div className="glass-panel rounded-xl overflow-hidden flex flex-col relative mt-2">
                    {loading && (
                        <div className="absolute inset-0 bg-charcoal/50 z-20 flex items-center justify-center backdrop-blur-sm">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                        </div>
                    )}
                    <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
                        <div className="flex items-center gap-2 cursor-pointer group">
                            <span className="font-semibold text-white tracking-wide text-sm group-hover:text-butterscotch transition-colors">EXPORT</span>
                            <span className="text-gray-500 text-xs">▼</span>
                        </div>
                        <div className="flex items-center gap-4">
                            <button className="text-gray-400 hover:text-white transition-colors">
                                <Search size={18} />
                            </button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    <th className="px-6 py-4 font-semibold">Receipt no.</th>
                                    <th className="px-6 py-4 font-semibold">Date</th>
                                    <th className="px-6 py-4 font-semibold">Employee</th>
                                    <th className="px-6 py-4 font-semibold">Customer</th>
                                    <th className="px-6 py-4 font-semibold text-center">Type</th>
                                    <th className="px-6 py-4 font-semibold text-right">Total</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan="6" className="px-6 py-16 text-center">
                                            <div className="flex flex-col items-center justify-center text-gray-500">
                                                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-4">
                                                    <Receipt size={40} className="text-gray-400" />
                                                </div>
                                                <p className="text-lg font-medium text-gray-400 mb-1">No data to display</p>
                                                <p className="text-sm">There are no sales in the selected time period</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    salesData.map((row, idx) => (
                                        <tr key={idx} onClick={() => openReceipt(row.receipt_no)} className="border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer">
                                            <td className="px-6 py-4 font-medium text-butterscotch">#{String(row.receipt_no).padStart(4, '0')}</td>
                                            <td className="px-6 py-4 text-white">{formatDateTime(row.date)}</td>
                                            <td className="px-6 py-4 text-white">{row.employee_name}</td>
                                            <td className="px-6 py-4 text-white">{row.customer_name || '-'}</td>
                                            <td className="px-6 py-4 text-center">
                                                {row.type === 'Refund' ? (
                                                    <span className="bg-[#EA4335]/20 text-[#EA4335] px-2 py-1 rounded text-xs">Refund</span>
                                                ) : (
                                                    <span className="text-gray-300">Sale</span>
                                                )}
                                            </td>
                                            <td className={`px-6 py-4 text-right font-medium ${row.type === 'Refund' ? 'text-[#EA4335]' : 'text-white'}`}>
                                                {formatCurrency(row.total)}
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                    <div className="p-4 border-t border-white/5 flex items-center justify-between text-sm text-gray-400 bg-black/20">
                        <div className="flex items-center gap-4">
                            <div className="flex gap-1">
                                <button className="w-8 h-8 flex items-center justify-center rounded border border-white/10 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-50">
                                    <ChevronLeft size={16} />
                                </button>
                                <button className="w-8 h-8 flex items-center justify-center rounded border border-white/10 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-50">
                                    <ChevronRight size={16} />
                                </button>
                            </div>
                            <span>Page: <input type="number" value="1" readOnly className="w-12 bg-charcoal border border-white/10 rounded px-2 py-1 text-center mx-2 text-white" /> of 1</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <span>Rows per page:</span>
                            <select className="bg-charcoal border border-white/10 rounded px-2 py-1 focus:outline-none text-white">
                                <option>10</option>
                                <option>25</option>
                                <option>50</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            {selectedReceipt && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in" onClick={() => setSelectedReceipt(null)}>
                    <div className="bg-charcoal border border-charcoal-light rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between px-6 py-4 border-b border-charcoal-light bg-charcoal-dark/40">
                            <div>
                                <h3 className="text-lg font-bold text-white tracking-wide">Receipt #{String(selectedReceipt.id).padStart(4, '0')}</h3>
                                <p className="text-xs text-gray-400 mt-0.5">Order details and payment receipt</p>
                            </div>
                            <button onClick={() => setSelectedReceipt(null)} className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors"><X size={20} /></button>
                        </div>
                        {receiptLoading || !selectedReceipt.items ? (
                            <div className="p-16 flex flex-col items-center justify-center gap-3">
                                <Loader2 size={32} className="animate-spin text-butterscotch" />
                                <span className="text-xs text-gray-400">Loading receipt details...</span>
                            </div>
                        ) : (
                            <>
                                <div className="p-6 space-y-5 text-sm overflow-y-auto custom-scrollbar flex-1">
                                    <div className="grid grid-cols-2 gap-3 text-white font-medium bg-charcoal-dark/30 p-3.5 rounded-xl border border-white/5">
                                        <div><span className="text-gray-400 block text-xs">Date</span>{formatDateTime(selectedReceipt.created_at)}</div>
                                        <div><span className="text-gray-400 block text-xs">Status</span><span className={`uppercase font-bold ${selectedReceipt.status === 'refunded' ? 'text-[#EA4335]' : 'text-[#34A853]'}`}>{selectedReceipt.status}</span></div>
                                        <div><span className="text-gray-400 block text-xs">Employee</span>{selectedReceipt.employee_name}</div>
                                        <div><span className="text-gray-400 block text-xs">Customer</span>{selectedReceipt.customer_name || '-'}</div>
                                        <div><span className="text-gray-400 block text-xs">Branch</span>{selectedReceipt.branch_name || '-'}</div>
                                        <div><span className="text-gray-400 block text-xs">POS Device</span><span className="text-butterscotch">{selectedReceipt.pos_device_name || 'Counter POS'}</span></div>
                                        <div><span className="text-gray-400 block text-xs">Dining Option</span>{selectedReceipt.dining_option_name || '-'}</div>
                                        {selectedReceipt.ticket_name && <div><span className="text-gray-400 block text-xs">Ticket</span>{selectedReceipt.ticket_name}</div>}
                                    </div>

                                    <div className="border-t border-white/10 pt-4">
                                        <div className="text-xs uppercase text-gray-400 font-semibold mb-2">Items</div>
                                        {selectedReceipt.items.length === 0 ? (
                                            <p className="text-gray-500">No items recorded.</p>
                                        ) : selectedReceipt.items.map(it => (
                                            <div key={it.id} className="flex justify-between py-1.5 text-gray-200">
                                                <div>
                                                    <span>{parseFloat(it.quantity)} x {it.name}</span>
                                                    {it.notes && <div className="text-xs text-gray-500">{it.notes}</div>}
                                                </div>
                                                <span>{formatCurrency(it.quantity * it.price_at_time)}</span>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="border-t border-white/10 pt-4 space-y-1.5">
                                        <div className="flex justify-between text-white"><span>Gross</span><span>{formatCurrency(selectedReceipt.gross_amount)}</span></div>
                                        {parseFloat(selectedReceipt.discount_amount) > 0 && (
                                            <div className="flex justify-between text-white"><span>Discount{selectedReceipt.discount_name ? ` (${selectedReceipt.discount_name})` : ''}</span><span>-{formatCurrency(selectedReceipt.discount_amount)}</span></div>
                                        )}
                                        {parseFloat(selectedReceipt.refund_amount) > 0 && (
                                            <div className="flex justify-between text-[#EA4335]"><span>Refunded</span><span>-{formatCurrency(selectedReceipt.refund_amount)}</span></div>
                                        )}
                                        <div className="flex justify-between text-white font-bold text-base pt-1"><span>Total</span><span>{formatCurrency(selectedReceipt.total_amount)}</span></div>
                                    </div>

                                    <div className="border-t border-white/10 pt-4">
                                        <div className="text-xs uppercase text-gray-400 font-semibold mb-2">Payments</div>
                                        {selectedReceipt.payments.length === 0 ? (
                                            <p className="text-gray-500">No payments recorded.</p>
                                        ) : selectedReceipt.payments.map((p, i) => (
                                            <div key={i} className="flex justify-between text-gray-200 capitalize"><span>{p.payment_method}</span><span>{formatCurrency(p.amount_paid)}</span></div>
                                        ))}
                                    </div>

                                    {printState && (
                                        <div className={`p-3 rounded-lg text-xs flex items-center gap-2 ${
                                            printState.type === 'loading' ? 'bg-butterscotch/10 text-butterscotch border border-butterscotch/20' :
                                            printState.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                                            'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                                        }`}>
                                            {printState.type === 'loading' && <Loader2 size={14} className="animate-spin" />}
                                            {printState.type === 'success' && <Check size={14} />}
                                            {printState.type === 'error' && <AlertCircle size={14} />}
                                            <span>{printState.msg}</span>
                                        </div>
                                    )}
                                </div>

                                <div className="px-6 py-4 border-t border-charcoal-light bg-charcoal-dark/40 flex items-center justify-between gap-4">
                                    <button 
                                        type="button"
                                        onClick={() => setSelectedReceipt(null)}
                                        className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
                                    >
                                        Close
                                    </button>
                                    <button 
                                        type="button"
                                        onClick={openPrinterSelect}
                                        disabled={printState?.type === 'loading'}
                                        className="px-5 py-2.5 bg-butterscotch hover:bg-butterscotch/90 text-charcoal-dark font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-lg shadow-butterscotch/20 active:scale-95 disabled:opacity-50 cursor-pointer"
                                    >
                                        {printState?.type === 'loading' ? (
                                            <>
                                                <Loader2 size={14} className="animate-spin" />
                                                Reprinting...
                                            </>
                                        ) : (
                                            <>
                                                <Printer size={14} />
                                                Reprint Receipt
                                            </>
                                        )}
                                    </button>
                                </div>
                            </>
                        )}
                    </div>
                </div>
            )}

            {/* Printer Selection Modal */}
            {printerSelectModal.isOpen && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[110] flex items-center justify-center p-4 animate-fade-in" onClick={() => setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))}>
                    <div className="bg-charcoal border border-charcoal-light rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-between pb-3 border-b border-charcoal-light">
                            <div className="flex items-center gap-3">
                                <div className="w-10 h-10 rounded-xl bg-butterscotch/10 flex items-center justify-center text-butterscotch border border-butterscotch/20">
                                    <Printer size={20} />
                                </div>
                                <div>
                                    <h3 className="text-base font-bold text-white">Select Printer to Reprint</h3>
                                    <p className="text-xs text-gray-400">Choose which printer receives Receipt #{String(selectedReceipt?.id).padStart(4, '0')}</p>
                                </div>
                            </div>
                            <button onClick={() => setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))} className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5"><X size={18} /></button>
                        </div>

                        {printerSelectModal.loading ? (
                            <div className="py-10 flex flex-col items-center justify-center gap-2 text-gray-400">
                                <Loader2 size={24} className="animate-spin text-butterscotch" />
                                <span className="text-xs">Finding available printers...</span>
                            </div>
                        ) : printerSelectModal.printers.length === 0 ? (
                            <div className="py-8 text-center text-gray-400 space-y-2">
                                <AlertCircle size={32} className="mx-auto text-amber-400" />
                                <p className="text-sm font-medium text-white">No Active Printers Configured</p>
                                <p className="text-xs text-gray-400 max-w-xs mx-auto">Please add or activate thermal printers in Settings &rarr; Printers.</p>
                            </div>
                        ) : (
                            <div className="space-y-2.5 max-h-64 overflow-y-auto custom-scrollbar">
                                {printerSelectModal.printers.map(p => {
                                    const isSelected = printerSelectModal.selectedPrinterId === p.id;
                                    return (
                                        <div
                                            key={p.id}
                                            onClick={() => setPrinterSelectModal(prev => ({ ...prev, selectedPrinterId: p.id }))}
                                            className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                                                isSelected 
                                                    ? 'bg-butterscotch/15 border-butterscotch/50 shadow-md shadow-butterscotch/5' 
                                                    : 'bg-charcoal-dark/40 border-white/5 hover:border-white/20 hover:bg-white/5'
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
                                                    {p.pos_device_name && <span className="text-butterscotch">POS: {p.pos_device_name}</span>}
                                                </div>
                                            </div>
                                            <div className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors ${
                                                isSelected ? 'border-butterscotch bg-butterscotch text-charcoal' : 'border-white/20'
                                            }`}>
                                                {isSelected && <Check size={12} strokeWidth={3} />}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <div className="pt-3 border-t border-charcoal-light flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setPrinterSelectModal(prev => ({ ...prev, isOpen: false }))}
                                className="px-4 py-2 text-xs font-semibold text-gray-400 hover:text-white rounded-lg hover:bg-white/5"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                disabled={!printerSelectModal.selectedPrinterId || printerSelectModal.loading}
                                onClick={() => confirmReprint(printerSelectModal.selectedPrinterId)}
                                className="px-5 py-2.5 bg-butterscotch hover:bg-butterscotch/90 text-charcoal-dark font-bold text-xs uppercase tracking-wider rounded-lg transition-all flex items-center gap-2 shadow-lg shadow-butterscotch/20 disabled:opacity-40 cursor-pointer active:scale-95"
                            >
                                <Printer size={14} />
                                Reprint on Selected
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
