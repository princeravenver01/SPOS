import React, { useState, useEffect } from 'react';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight,
    User,
    Receipt,
    Columns,
    Download,
    FileText,
    Eye,
    X,
    Percent
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesByDiscount() {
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

    const [selectedDiscount, setSelectedDiscount] = useState(null);
    const [discountDetailData, setDiscountDetailData] = useState(null);
    const [loadingDiscountDetail, setLoadingDiscountDetail] = useState(false);

    const handleRowClick = async (disc) => {
        setSelectedDiscount(disc);
        setLoadingDiscountDetail(true);
        try {
            const queryParams = new URLSearchParams({
                startDate,
                endDate
            });
            if (employeeId !== 'all') queryParams.append('employeeId', employeeId);
            if (branchId !== 'all') queryParams.append('branchId', branchId);
            queryParams.append('discountName', disc.name);

            const res = await fetch(`/api/reports/sales-by-discount/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setDiscountDetailData(data);
            } else {
                setDiscountDetailData({ orders: [] });
            }
        } catch (e) {
            setDiscountDetailData({ orders: [] });
        } finally {
            setLoadingDiscountDetail(false);
        }
    };

    const handleExportDiscountExcel = () => {
        if (!selectedDiscount) return;
        const filename = `Discount_Detail_${(selectedDiscount.name || 'Discount').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        const orders = discountDetailData?.orders || [];
        
        if (orders.length > 0) {
            exportToCSV(filename, [
                { label: 'Order / Receipt #', key: 'order_id', format: (val, row) => row.order_number || `#${row.order_id || row.id}` },
                { label: 'Date & Time', key: 'created_at', format: v => v ? new Date(v).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: v => v || '-' },
                { label: 'Cashier', key: 'cashier_name', format: v => v || 'Staff' },
                { label: 'Gross (PHP)', key: 'gross_amount', format: v => Number(v || 0).toFixed(2) },
                { label: 'Discount (PHP)', key: 'discount_amount', format: v => Number(v || 0).toFixed(2) },
                { label: 'Net (PHP)', key: 'net_amount', format: v => Number(v || 0).toFixed(2) }
            ], orders);
        } else {
            exportToCSV(filename, [
                { label: 'Discount Name', key: 'name' },
                { label: 'Discounts Applied', key: 'discounts_applied' },
                { label: 'Amount Discounted (PHP)', key: 'amount_discounted', format: v => Number(v || 0).toFixed(2) }
            ], [selectedDiscount]);
        }
    };

    const handlePrintDiscountPDF = () => {
        if (!selectedDiscount) return;
        const orders = discountDetailData?.orders || [];
        printReportPDF({
            title: `Discount Audit: ${selectedDiscount.name}`,
            subtitle: `Silingan Gastro POS - Reductions Applied (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Discount Type', value: selectedDiscount.name },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Times Applied', value: String(selectedDiscount.discounts_applied) },
                { label: 'Total Discount Value', value: formatCurrency(selectedDiscount.amount_discounted) }
            ],
            columns: [
                { label: 'Order #', key: 'order_id', format: (v, r) => r.order_number || `#${r.order_id || r.id}` },
                { label: 'Date & Time', key: 'created_at', format: v => v ? new Date(v).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: v => v || '-' },
                { label: 'Cashier', key: 'cashier_name', format: v => v || 'Staff' },
                { label: 'Gross', key: 'gross_amount', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'Deduction', key: 'discount_amount', align: 'right', format: v => `-₱${Number(v || 0).toFixed(2)}` },
                { label: 'Net', key: 'net_amount', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` }
            ],
            rows: orders,
            totals: [
                { label: 'Discounts Applied', value: String(selectedDiscount.discounts_applied) },
                { label: 'Total Value Discounted', value: formatCurrency(selectedDiscount.amount_discounted), isBold: true }
            ]
        });
    };

    const handleExport = () => {
        const filename = `Sales_By_Discount_${startDate}_to_${endDate}`;
        exportToCSV(filename, [
            { label: 'Name', key: 'name' },
            { label: 'Discounts applied', key: 'discounts_applied' },
            { label: 'Amount discounted (PHP)', key: 'amount_discounted', format: v => Number(v || 0).toFixed(2) }
        ], salesData || []);
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByDiscount();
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

    const fetchSalesByDiscount = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-discount', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by discount", error);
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
                            <Download size={16} /> EXPORT
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    <th className="px-6 py-4 font-semibold w-1/3">Name</th>
                                    <th className="px-6 py-4 font-semibold text-center w-1/3">Discounts applied</th>
                                    <th className="px-6 py-4 font-semibold text-right w-1/3">Amount discounted</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan="3" className="px-6 py-16 text-center">
                                            <div className="flex flex-col items-center justify-center text-gray-500">
                                                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-4">
                                                    <Receipt size={40} className="text-gray-400" />
                                                </div>
                                                <p className="text-lg font-medium text-gray-400 mb-1">No data to display</p>
                                                <p className="text-sm">There are no discounts in the selected time period</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    salesData.map((row, idx) => (
                                        <tr 
                                            key={idx} 
                                            onClick={() => handleRowClick(row)}
                                            className="border-b border-white/5 hover:bg-butterscotch/10 transition-colors cursor-pointer group"
                                            title="Click to view discount orders breakdown, download PDF or Excel"
                                        >
                                            <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                <span>{row.name}</span>
                                                <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                            </td>
                                            <td className="px-6 py-4 text-center text-white font-bold">{row.discounts_applied}</td>
                                            <td className="px-6 py-4 text-right text-butterscotch font-bold">{formatCurrency(row.amount_discounted)}</td>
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

            {/* Discount Detail Modal */}
            {selectedDiscount && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass-panel w-full max-w-4xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden border border-white/10 shadow-2xl animate-fade-in-up">
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <Percent size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span>{selectedDiscount.name}</span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        All orders where discount was applied from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintDiscountPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportDiscountExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedDiscount(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="p-6 overflow-y-auto space-y-6 flex-1">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="p-4 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-xs text-gray-400 uppercase font-semibold block">Discounts Applied</span>
                                    <span className="text-2xl font-black text-white mt-1 block">{selectedDiscount.discounts_applied}</span>
                                </div>
                                <div className="p-4 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-xs text-gray-400 uppercase font-semibold block">Total Amount Discounted</span>
                                    <span className="text-2xl font-black text-butterscotch mt-1 block">{formatCurrency(selectedDiscount.amount_discounted)}</span>
                                </div>
                            </div>

                            {loadingDiscountDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading orders with discounts...</span>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                            Orders Affected ({discountDetailData?.orders?.length || 0})
                                        </h4>
                                    </div>

                                    <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Order / Receipt</th>
                                                    <th className="px-4 py-3 font-semibold">Date & Time</th>
                                                    <th className="px-4 py-3 font-semibold">Ticket / Table</th>
                                                    <th className="px-4 py-3 font-semibold">Cashier</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Gross</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Discount</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Net</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/5">
                                                {(!discountDetailData?.orders || discountDetailData.orders.length === 0) ? (
                                                    <tr>
                                                        <td colSpan="7" className="px-4 py-8 text-center text-gray-500">
                                                            No orders found with discounts.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    discountDetailData.orders.map((ord, i) => (
                                                        <tr key={i} className="hover:bg-white/5 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-white">{ord.order_number || `#${ord.order_id || ord.id}`}</td>
                                                            <td className="px-4 py-3 text-gray-400">{new Date(ord.created_at).toLocaleString()}</td>
                                                            <td className="px-4 py-3 text-gray-300">{ord.ticket_name || '-'}</td>
                                                            <td className="px-4 py-3 text-gray-300">{ord.cashier_name || 'Staff'}</td>
                                                            <td className="px-4 py-3 text-right text-gray-300">₱{Number(ord.gross_amount || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right text-butterscotch font-bold">-₱{Number(ord.discount_amount || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right font-bold text-white">₱{Number(ord.net_amount || 0).toFixed(2)}</td>
                                                        </tr>
                                                    ))
                                                )}
                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="p-4 border-t border-white/10 flex justify-between items-center bg-black/40 text-xs text-gray-400">
                            <span>Silingan Gastro POS Discount Breakdown</span>
                            <button
                                onClick={() => setSelectedDiscount(null)}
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
