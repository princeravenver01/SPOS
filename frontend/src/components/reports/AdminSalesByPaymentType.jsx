import React, { useState, useEffect } from 'react';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight, 
    Download, 
    User,
    Receipt,
    Columns,
    FileText,
    Eye,
    X,
    CreditCard
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesByPaymentType() {
    const [salesData, setSalesData] = useState([]);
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

    // Column visibility definitions
    const defaultColumns = [
        { key: 'payment_type', label: 'Payment type', visible: true, disabled: true },
        { key: 'payment_transactions', label: 'Payment transactions', visible: true },
        { key: 'payment_amount', label: 'Payment amount', visible: true },
        { key: 'refund_transactions', label: 'Refund transactions', visible: true },
        { key: 'refund_amount', label: 'Refund amount', visible: true },
        { key: 'net_amount', label: 'Net amount', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_by_payment');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const [selectedPayment, setSelectedPayment] = useState(null);
    const [paymentDetailData, setPaymentDetailData] = useState(null);
    const [loadingPaymentDetail, setLoadingPaymentDetail] = useState(false);

    const handleRowClick = async (payment) => {
        setSelectedPayment(payment);
        setLoadingPaymentDetail(true);
        try {
            const queryParams = new URLSearchParams({
                startDate,
                endDate,
                paymentType: payment.payment_type || ''
            });
            if (employeeId !== 'all') queryParams.append('employeeId', employeeId);
            if (branchId !== 'all') queryParams.append('branchId', branchId);

            const res = await fetch(`/api/reports/sales-by-payment-type/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setPaymentDetailData(data);
            } else {
                setPaymentDetailData({ transactions: [] });
            }
        } catch (e) {
            console.error('Error fetching payment type detail', e);
            setPaymentDetailData({ transactions: [] });
        } finally {
            setLoadingPaymentDetail(false);
        }
    };

    const handleExportPaymentExcel = () => {
        if (!selectedPayment) return;
        const filename = `Payment_${(selectedPayment.payment_type || 'Type').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        const txs = paymentDetailData?.transactions || [];
        
        if (txs.length > 0) {
            exportToCSV(filename, [
                { label: 'Order / Receipt #', key: 'order_id', format: (val, row) => row.order_number || `#${row.order_id || val}` },
                { label: 'Date & Time', key: 'created_at', format: (val) => val ? new Date(val).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (val) => val || '-' },
                { label: 'Payment Method', key: 'payment_method', format: (val) => val || 'Cash' },
                { label: 'Cashier', key: 'cashier_name', format: (val) => val || 'Staff' },
                { label: 'Amount Paid (PHP)', key: 'amount_paid', format: (val) => Number(val || 0).toFixed(2) }
            ], txs);
        } else {
            exportToCSV(filename, [
                { label: 'Payment Type', key: 'payment_type' },
                { label: 'Transactions', key: 'payment_transactions' },
                { label: 'Payment Amount', key: 'payment_amount' },
                { label: 'Refund Amount', key: 'refund_amount' },
                { label: 'Net Amount', key: 'net_amount' }
            ], [selectedPayment]);
        }
    };

    const handlePrintPaymentPDF = () => {
        if (!selectedPayment) return;
        const txs = paymentDetailData?.transactions || [];
        printReportPDF({
            title: `Payment Method Breakdown: ${selectedPayment.payment_type}`,
            subtitle: `Silingan Gastro POS - Tender Audit (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Payment Method', value: selectedPayment.payment_type },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Total Transactions', value: String(selectedPayment.payment_transactions) },
                { label: 'Gross Collected', value: formatCurrency(selectedPayment.payment_amount) },
                { label: 'Refunds Issued', value: formatCurrency(selectedPayment.refund_amount) },
                { label: 'Net Collected', value: formatCurrency(selectedPayment.net_amount) }
            ],
            columns: [
                { label: 'Order #', key: 'order_id', format: (v, r) => r.order_number || `#${r.order_id || v}` },
                { label: 'Date & Time', key: 'created_at', format: (v) => v ? new Date(v).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (v) => v || '-' },
                { label: 'Cashier', key: 'cashier_name', format: (v) => v || 'Staff' },
                { label: 'Tendered', key: 'amount_paid', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` }
            ],
            rows: txs,
            totals: [
                { label: 'Transactions Count', value: String(selectedPayment.payment_transactions) },
                { label: 'Total Tendered', value: formatCurrency(selectedPayment.payment_amount) },
                { label: 'Refunds Deducted', value: formatCurrency(selectedPayment.refund_amount) },
                { label: 'Net Settled', value: formatCurrency(selectedPayment.net_amount), isBold: true }
            ]
        });
    };

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_by_payment', JSON.stringify(updated));
        } catch {}
    };

    const isColVisible = (key) => {
        const col = columns.find(c => c.key === key);
        return col ? col.visible : true;
    };

    const handleExport = () => {
        const visibleCols = columns.filter(c => c.visible).map(c => ({
            label: c.label,
            key: c.key,
            format: (val) => {
                if (['payment_transactions', 'refund_transactions'].includes(c.key)) return Number(val || 0);
                if (['payment_amount', 'refund_amount', 'net_amount'].includes(c.key)) {
                    return Number(val || 0).toFixed(2);
                }
                return val || '';
            }
        }));

        const filename = `Sales_By_Payment_Type_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, salesData || []);
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByPaymentType();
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

    const fetchSalesByPaymentType = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-payment-type', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by payment type", error);
        } finally {
            setLoading(false);
        }
    };

    const formatCurrency = (value) => {
        return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value || 0);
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

                {/* Data Table */}
                <div className="glass-panel rounded-xl overflow-hidden flex flex-col relative">
                    {loading && (
                        <div className="absolute inset-0 bg-charcoal/50 z-20 flex items-center justify-center backdrop-blur-sm">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                        </div>
                    )}
                    <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
                        <button 
                            onClick={handleExport}
                            className="font-semibold text-white tracking-wide text-sm hover:text-butterscotch transition-colors flex items-center gap-1.5 cursor-pointer"
                            title="Export to CSV"
                        >
                            EXPORT
                        </button>
                        <div className="flex items-center gap-3">
                            <ColumnVisibilityDropdown 
                                columns={columns} 
                                onChange={handleColumnsChange} 
                                defaultColumns={defaultColumns} 
                            />
                            <button 
                                onClick={handleExport}
                                className="p-1.5 rounded-lg border border-white/10 text-gray-400 hover:text-butterscotch hover:bg-white/10 transition-colors cursor-pointer"
                                title="Export to CSV"
                            >
                                <Download size={18} />
                            </button>
                        </div>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    {isColVisible('payment_type') && <th className="px-6 py-4 font-semibold">Payment type</th>}
                                    {isColVisible('payment_transactions') && <th className="px-6 py-4 font-semibold text-right">Payment transactions</th>}
                                    {isColVisible('payment_amount') && <th className="px-6 py-4 font-semibold text-right">Payment amount</th>}
                                    {isColVisible('refund_transactions') && <th className="px-6 py-4 font-semibold text-right">Refund transactions</th>}
                                    {isColVisible('refund_amount') && <th className="px-6 py-4 font-semibold text-right">Refund amount</th>}
                                    {isColVisible('net_amount') && <th className="px-6 py-4 font-semibold text-right">Net amount</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan={columns.filter(c => c.visible).length || 6} className="px-6 py-16 text-center">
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
                                        <tr 
                                            key={idx} 
                                            onClick={() => handleRowClick(row)}
                                            className="border-b border-white/5 hover:bg-butterscotch/10 transition-colors cursor-pointer group"
                                            title="Click to view payments under this method, download PDF or Excel"
                                        >
                                            {isColVisible('payment_type') && (
                                                <td className="px-6 py-4 font-medium text-white capitalize flex items-center gap-2">
                                                    <span>{row.payment_type}</span>
                                                    <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                                </td>
                                            )}
                                            {isColVisible('payment_transactions') && <td className="px-6 py-4 text-right text-white font-bold">{row.payment_transactions}</td>}
                                            {isColVisible('payment_amount') && <td className="px-6 py-4 text-right text-white font-bold">{formatCurrency(row.payment_amount)}</td>}
                                            {isColVisible('refund_transactions') && <td className="px-6 py-4 text-right text-white">{row.refund_transactions}</td>}
                                            {isColVisible('refund_amount') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.refund_amount)}</td>}
                                            {isColVisible('net_amount') && <td className="px-6 py-4 text-right text-white text-emerald-400 font-bold">{formatCurrency(row.net_amount)}</td>}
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

            {/* Payment Detail Modal */}
            {selectedPayment && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass-panel w-full max-w-5xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden border border-white/10 shadow-2xl animate-fade-in-up">
                        {/* Modal Header */}
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <CreditCard size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2 capitalize">
                                        <span>{selectedPayment.payment_type}</span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Settlements and transaction history from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintPaymentPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportPaymentExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedPayment(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-6 flex-1">
                            {/* Summary Metrics */}
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Total Transactions</span>
                                    <span className="text-base font-black text-white mt-1 block">{selectedPayment.payment_transactions}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Total Tendered</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedPayment.payment_amount)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Refunds</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedPayment.refund_amount)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Net Collected</span>
                                    <span className="text-base font-black text-emerald-400 mt-1 block">{formatCurrency(selectedPayment.net_amount)}</span>
                                </div>
                            </div>

                            {loadingPaymentDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading payment transactions...</span>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                            Payment Transactions ({paymentDetailData?.transactions?.length || 0})
                                        </h4>
                                        <span className="text-[11px] text-gray-500">Every settlement recorded</span>
                                    </div>

                                    <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Order / Receipt</th>
                                                    <th className="px-4 py-3 font-semibold">Date & Time</th>
                                                    <th className="px-4 py-3 font-semibold">Ticket / Table</th>
                                                    <th className="px-4 py-3 font-semibold">Cashier</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Amount Paid</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/5">
                                                {(!paymentDetailData?.transactions || paymentDetailData.transactions.length === 0) ? (
                                                    <tr>
                                                        <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                                                            No transactions recorded under this payment method in this date range.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    paymentDetailData.transactions.map((tx, i) => (
                                                        <tr key={i} className="hover:bg-white/5 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-white">{tx.order_number || `#${tx.order_id}`}</td>
                                                            <td className="px-4 py-3 text-gray-400">
                                                                {new Date(tx.created_at).toLocaleString()}
                                                            </td>
                                                            <td className="px-4 py-3 text-gray-300">{tx.ticket_name || '-'}</td>
                                                            <td className="px-4 py-3 text-gray-300">{tx.cashier_name || 'Staff'}</td>
                                                            <td className="px-4 py-3 text-right font-bold text-butterscotch">
                                                                ₱{Number(tx.amount_paid || 0).toFixed(2)}
                                                            </td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Modal Footer */}
                        <div className="p-4 border-t border-white/10 flex justify-between items-center bg-black/40 text-xs text-gray-400">
                            <span>Silingan Gastro POS Tender Audit</span>
                            <button
                                onClick={() => setSelectedPayment(null)}
                                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold transition-colors cursor-pointer"
                            >
                                Close Detail
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </AdminLayout>
    );
}
