import React, { useState, useEffect } from 'react';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight,
    Clock,
    Download,
    FileText,
    Eye,
    X,
    UserCheck,
    DollarSign,
    ShieldCheck
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminShifts() {
    const [salesData, setSalesData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [hasData, setHasData] = useState(false);
    const [selectedShift, setSelectedShift] = useState(null);
    
    // Default date range: Past 30 days
    const today = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(today.getDate() - 30);
    
    const [startDate, setStartDate] = useState(toManilaDateInput(thirtyDaysAgo));
    const [endDate, setEndDate] = useState(toManilaDateInput(today));
    const [branchId, setBranchId] = useState('all');

    useEffect(() => {
        fetchShifts();
    }, [startDate, endDate, branchId]);

    const fetchShifts = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/shifts', { startDate, endDate, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch shifts", error);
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

    const handleExportAll = () => {
        const filename = `Shifts_Report_${startDate}_to_${endDate}`;
        exportToCSV(filename, [
            { label: 'Shift ID', key: 'id' },
            { label: 'Status', key: 'status', format: v => (v || '').toUpperCase() },
            { label: 'Cashier', key: 'cashier_name' },
            { label: 'Branch', key: 'branch_name' },
            { label: 'POS Terminal', key: 'pos_device_name' },
            { label: 'Opening Time', key: 'opening_time' },
            { label: 'Closing Time', key: 'closing_time', format: v => v || 'In progress' },
            { label: 'Starting Cash (PHP)', key: 'starting_cash', format: v => Number(v || 0).toFixed(2) },
            { label: 'Cash Payments (PHP)', key: 'cash_payments', format: v => Number(v || 0).toFixed(2) },
            { label: 'Refunds (PHP)', key: 'cash_refunds', format: v => Number(v || 0).toFixed(2) },
            { label: 'Paid In (PHP)', key: 'paid_in', format: v => Number(v || 0).toFixed(2) },
            { label: 'Paid Out (PHP)', key: 'paid_out', format: v => Number(v || 0).toFixed(2) },
            { label: 'Expected Cash (PHP)', key: 'expected_cash', format: v => Number(v || 0).toFixed(2) },
            { label: 'Actual Cash (PHP)', key: 'actual_cash', format: v => v !== null && v !== undefined ? Number(v).toFixed(2) : 'N/A' },
            { label: 'Difference (PHP)', key: 'difference', format: v => v !== null && v !== undefined ? Number(v).toFixed(2) : 'N/A' },
            { label: 'Orders Count', key: 'orders_count' },
            { label: 'Net Sales (PHP)', key: 'net_sales', format: v => Number(v || 0).toFixed(2) }
        ], salesData || []);
    };

    const handleExportShiftExcel = () => {
        if (!selectedShift) return;
        const filename = `Shift_${selectedShift.id}_${(selectedShift.cashier_name || 'Staff').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        exportToCSV(filename, [
            { label: 'Metric / Field', key: 'field' },
            { label: 'Value', key: 'value' }
        ], [
            { field: 'Shift ID', value: selectedShift.id },
            { field: 'Status', value: (selectedShift.status || '').toUpperCase() },
            { field: 'Cashier', value: selectedShift.cashier_name },
            { field: 'Branch', value: selectedShift.branch_name },
            { field: 'POS Terminal', value: selectedShift.pos_device_name },
            { field: 'Opening Time', value: selectedShift.opening_time },
            { field: 'Closing Time', value: selectedShift.closing_time || 'In progress' },
            { field: 'Starting Cash (PHP)', value: Number(selectedShift.starting_cash || 0).toFixed(2) },
            { field: 'Cash Payments (PHP)', value: Number(selectedShift.cash_payments || 0).toFixed(2) },
            { field: 'Refunds (PHP)', value: Number(selectedShift.cash_refunds || 0).toFixed(2) },
            { field: 'Paid In (PHP)', value: Number(selectedShift.paid_in || 0).toFixed(2) },
            { field: 'Paid Out (PHP)', value: Number(selectedShift.paid_out || 0).toFixed(2) },
            { field: 'Expected Cash (PHP)', value: Number(selectedShift.expected_cash || 0).toFixed(2) },
            { field: 'Actual Cash (PHP)', value: selectedShift.actual_cash !== null ? Number(selectedShift.actual_cash).toFixed(2) : 'N/A' },
            { field: 'Difference (PHP)', value: selectedShift.difference !== null ? Number(selectedShift.difference).toFixed(2) : 'N/A' },
            { field: 'Total Orders', value: selectedShift.orders_count },
            { field: 'Total Net Sales (PHP)', value: Number(selectedShift.net_sales || 0).toFixed(2) }
        ]);
    };

    const handlePrintShiftPDF = () => {
        if (!selectedShift) return;
        const isOpen = selectedShift.status === 'open';
        const expected = isOpen
            ? parseFloat(selectedShift.starting_cash || 0) + parseFloat(selectedShift.cash_payments || 0) - parseFloat(selectedShift.cash_refunds || 0) + parseFloat(selectedShift.paid_in || 0) - parseFloat(selectedShift.paid_out || 0)
            : selectedShift.expected_cash;

        printReportPDF({
            title: `Shift Drawer Report #${selectedShift.id}`,
            subtitle: `Cashier: ${selectedShift.cashier_name} | Branch: ${selectedShift.branch_name}`,
            metadata: [
                { label: 'Shift ID', value: `#${selectedShift.id}` },
                { label: 'Status', value: (selectedShift.status || '').toUpperCase() },
                { label: 'Cashier', value: selectedShift.cashier_name },
                { label: 'Terminal', value: selectedShift.pos_device_name || 'POS #1' },
                { label: 'Opening Time', value: selectedShift.opening_time },
                { label: 'Closing Time', value: selectedShift.closing_time || 'In progress' },
                { label: 'Orders Processed', value: `${selectedShift.orders_count || 0} orders` },
                { label: 'Net Sales Turnover', value: formatCurrency(selectedShift.net_sales) }
            ],
            columns: [
                { label: 'Cash Drawer Component', key: 'name' },
                { label: 'Transaction Type / Description', key: 'desc' },
                { label: 'Amount', key: 'amount', align: 'right', format: v => typeof v === 'number' ? formatCurrency(v) : v }
            ],
            rows: [
                { name: 'Starting Cash Float', desc: 'Opening drawer cash base', amount: parseFloat(selectedShift.starting_cash || 0) },
                { name: 'Cash Sales Collected', desc: 'Direct cash tender from customer orders', amount: parseFloat(selectedShift.cash_payments || 0) },
                { name: 'Cash Refunds Disbursed', desc: 'Returned customer funds', amount: -parseFloat(selectedShift.cash_refunds || 0) },
                { name: 'Paid In (Petty Cash)', desc: 'Drawer cash replenishment', amount: parseFloat(selectedShift.paid_in || 0) },
                { name: 'Paid Out (Petty Cash)', desc: 'Vendor pay-out or operational expense', amount: -parseFloat(selectedShift.paid_out || 0) },
                { name: 'Expected Drawer Balance', desc: 'Mathematical cash total expected in till', amount: parseFloat(expected || 0) },
                { name: 'Actual Counted Cash', desc: 'Physical currency counted at close', amount: selectedShift.actual_cash !== null ? parseFloat(selectedShift.actual_cash) : 'Uncounted (Open)' },
                { name: 'Discrepancy (Over / Short)', desc: 'Actual minus Expected cash balance', amount: selectedShift.difference !== null ? parseFloat(selectedShift.difference) : 'N/A' }
            ],
            totals: [
                { label: 'Expected Till Cash', value: formatCurrency(expected), isBold: true },
                { label: 'Actual Till Cash', value: selectedShift.actual_cash !== null ? formatCurrency(selectedShift.actual_cash) : 'Open', isBold: true },
                { label: 'Variance', value: selectedShift.difference !== null ? formatCurrency(selectedShift.difference) : '0.00', isBold: true }
            ]
        });
    };

    return (
        <AdminLayout>
            <div className="flex flex-col space-y-6 max-w-7xl mx-auto pb-10">
                {/* Top Controls */}
                <div className="flex items-center gap-4 bg-white/5 p-4 rounded-xl border border-white/10 backdrop-blur-md w-fit">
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
                </div>

                {/* Data Table */}
                <div className="glass-panel rounded-xl overflow-hidden flex flex-col relative">
                    {loading && (
                        <div className="absolute inset-0 bg-charcoal/50 z-20 flex items-center justify-center backdrop-blur-sm">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                        </div>
                    )}
                    <div className="p-4 border-b border-white/10 flex justify-between items-center bg-white/5">
                        <span className="font-semibold text-white tracking-wide text-sm">CASH DRAWER & SHIFTS AUDIT</span>
                        <button
                            onClick={handleExportAll}
                            className="flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition-colors"
                        >
                            <Download size={14} /> Export CSV
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    <th className="px-4 py-4 font-semibold">Status</th>
                                    <th className="px-4 py-4 font-semibold">Cashier</th>
                                    <th className="px-4 py-4 font-semibold">Branch / POS</th>
                                    <th className="px-4 py-4 font-semibold">Opened</th>
                                    <th className="px-4 py-4 font-semibold">Closed</th>
                                    <th className="px-4 py-4 font-semibold text-right">Starting cash</th>
                                    <th className="px-4 py-4 font-semibold text-right">Cash payments</th>
                                    <th className="px-4 py-4 font-semibold text-right">Refunds</th>
                                    <th className="px-4 py-4 font-semibold text-right">Paid in / out</th>
                                    <th className="px-4 py-4 font-semibold text-right">Expected</th>
                                    <th className="px-4 py-4 font-semibold text-right">Actual</th>
                                    <th className="px-4 py-4 font-semibold text-right">Difference</th>
                                    <th className="px-4 py-4 font-semibold text-right">Orders</th>
                                    <th className="px-4 py-4 font-semibold text-right">Net sales</th>
                                    <th className="px-4 py-4 font-semibold text-center w-20">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan="15" className="px-6 py-20 text-center">
                                            <div className="flex flex-col items-center justify-center text-gray-500">
                                                <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mb-6">
                                                    <Clock size={48} className="text-gray-400" />
                                                </div>
                                                <p className="text-xl font-medium text-gray-400 mb-2">No data to display</p>
                                                <p className="text-sm">There are no shifts in the selected time period</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    salesData.map((row) => {
                                        const isOpen = row.status === 'open';
                                        const hasActual = row.actual_cash !== null && row.actual_cash !== undefined;
                                        const diff = parseFloat(row.difference || 0);
                                        const expected = isOpen
                                            ? parseFloat(row.starting_cash || 0) + parseFloat(row.cash_payments || 0) - parseFloat(row.cash_refunds || 0) + parseFloat(row.paid_in || 0) - parseFloat(row.paid_out || 0)
                                            : row.expected_cash;
                                        return (
                                            <tr 
                                                key={row.id} 
                                                onClick={() => setSelectedShift(row)}
                                                className="border-b border-white/5 hover:bg-white/10 cursor-pointer transition-colors group"
                                            >
                                                <td className="px-4 py-4">
                                                    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold uppercase tracking-wider ${isOpen ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-500/20 text-gray-300'}`}>
                                                        <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'bg-emerald-400 animate-pulse' : 'bg-gray-400'}`}></span>
                                                        {isOpen ? 'Open' : 'Closed'}
                                                    </span>
                                                </td>
                                                <td className="px-4 py-4 font-medium text-white group-hover:text-butterscotch transition-colors">{row.cashier_name}</td>
                                                <td className="px-4 py-4 text-white">
                                                    <div>{row.branch_name}</div>
                                                    <div className="text-xs text-gray-500">{row.pos_device_name}</div>
                                                </td>
                                                <td className="px-4 py-4 text-white text-xs">{row.opening_time}</td>
                                                <td className="px-4 py-4 text-white text-xs">{row.closing_time || <span className="text-gray-500">In progress</span>}</td>
                                                <td className="px-4 py-4 text-right text-white">{formatCurrency(row.starting_cash)}</td>
                                                <td className="px-4 py-4 text-right text-white">{formatCurrency(row.cash_payments)}</td>
                                                <td className="px-4 py-4 text-right text-white">{formatCurrency(row.cash_refunds)}</td>
                                                <td className="px-4 py-4 text-right text-white">{formatCurrency(row.paid_in)} / {formatCurrency(row.paid_out)}</td>
                                                <td className="px-4 py-4 text-right text-white font-medium">{formatCurrency(expected)}</td>
                                                <td className="px-4 py-4 text-right text-white font-medium">{hasActual ? formatCurrency(row.actual_cash) : '-'}</td>
                                                <td className={`px-4 py-4 text-right font-medium ${!hasActual ? 'text-gray-500' : diff < 0 ? 'text-red-400' : diff > 0 ? 'text-emerald-400' : 'text-white'}`}>
                                                    {hasActual ? formatCurrency(row.difference) : '-'}
                                                </td>
                                                <td className="px-4 py-4 text-right text-white">{row.orders_count}</td>
                                                <td className="px-4 py-4 text-right text-butterscotch font-semibold">{formatCurrency(row.net_sales)}</td>
                                                <td className="px-4 py-4 text-center">
                                                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-butterscotch/10 text-butterscotch text-xs font-medium group-hover:bg-butterscotch group-hover:text-black transition-colors">
                                                        <Eye size={12} /> View
                                                    </span>
                                                </td>
                                            </tr>
                                        );
                                    })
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

                {/* Shift Detail Modal */}
                {selectedShift && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
                        <div className="bg-[#18191c] border border-white/10 rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                            {/* Modal Header */}
                            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-butterscotch/10 text-butterscotch rounded-xl">
                                        <Clock size={24} />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2">
                                            <h3 className="text-xl font-bold text-white">Shift #{selectedShift.id} Details</h3>
                                            <span className={`px-2 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${selectedShift.status === 'open' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-gray-500/20 text-gray-300'}`}>
                                                {selectedShift.status}
                                            </span>
                                        </div>
                                        <p className="text-xs text-gray-400 mt-0.5">Cashier: {selectedShift.cashier_name} | {selectedShift.branch_name}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={handleExportShiftExcel}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#107c41]/20 hover:bg-[#107c41]/30 border border-[#107c41]/40 text-[#2dd4bf] rounded-lg text-xs font-medium transition-colors"
                                        title="Export Excel"
                                    >
                                        <Download size={14} /> Excel
                                    </button>
                                    <button 
                                        onClick={handlePrintShiftPDF}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-medium transition-colors"
                                        title="Download PDF"
                                    >
                                        <FileText size={14} /> PDF
                                    </button>
                                    <button 
                                        onClick={() => setSelectedShift(null)}
                                        className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors ml-2"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto space-y-6">
                                {/* Cash Metrics Cards */}
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-3">
                                        <div className="text-xs text-gray-400">Starting Float</div>
                                        <div className="text-base font-bold text-white mt-1">{formatCurrency(selectedShift.starting_cash)}</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-3">
                                        <div className="text-xs text-gray-400">Cash Collected</div>
                                        <div className="text-base font-bold text-emerald-400 mt-1">{formatCurrency(selectedShift.cash_payments)}</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-3">
                                        <div className="text-xs text-gray-400">Refunds Issued</div>
                                        <div className="text-base font-bold text-rose-400 mt-1">{formatCurrency(selectedShift.cash_refunds)}</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-3">
                                        <div className="text-xs text-gray-400">Paid In / Out</div>
                                        <div className="text-xs font-bold text-white mt-1">+{formatCurrency(selectedShift.paid_in)} / -{formatCurrency(selectedShift.paid_out)}</div>
                                    </div>
                                </div>

                                {/* Shift Reconciliation Summary */}
                                <div className="bg-black/30 rounded-xl p-5 border border-white/5 space-y-3">
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400 flex items-center gap-2">
                                        <ShieldCheck size={16} className="text-butterscotch" /> Drawer Balancing Audit
                                    </h4>
                                    
                                    <div className="divide-y divide-white/5 text-sm">
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Opened At:</span>
                                            <span className="font-mono text-white">{selectedShift.opening_time}</span>
                                        </div>
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Closed At:</span>
                                            <span className="font-mono text-white">{selectedShift.closing_time || 'In Progress (Active)'}</span>
                                        </div>
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Total Sales Orders:</span>
                                            <span className="font-mono text-white">{selectedShift.orders_count} transactions</span>
                                        </div>
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Total Net Sales Turnover:</span>
                                            <span className="font-mono text-butterscotch font-bold">{formatCurrency(selectedShift.net_sales)}</span>
                                        </div>
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Expected Till Cash:</span>
                                            <span className="font-mono text-white font-bold">{formatCurrency(selectedShift.expected_cash)}</span>
                                        </div>
                                        <div className="flex justify-between py-2 text-gray-300">
                                            <span>Actual Counted Cash:</span>
                                            <span className="font-mono text-white font-bold">
                                                {selectedShift.actual_cash !== null ? formatCurrency(selectedShift.actual_cash) : 'Uncounted'}
                                            </span>
                                        </div>
                                        <div className="flex justify-between py-2 text-base font-bold">
                                            <span>Discrepancy (Variance):</span>
                                            <span className={`font-mono ${parseFloat(selectedShift.difference || 0) < 0 ? 'text-red-400' : parseFloat(selectedShift.difference || 0) > 0 ? 'text-emerald-400' : 'text-white'}`}>
                                                {selectedShift.difference !== null ? formatCurrency(selectedShift.difference) : 'N/A'}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 border-t border-white/10 flex justify-end gap-3 bg-white/[0.02]">
                                <button
                                    onClick={() => setSelectedShift(null)}
                                    className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm font-medium transition-colors"
                                >
                                    Close
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </AdminLayout>
    );
}
