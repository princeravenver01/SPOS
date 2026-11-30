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
    X
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesByEmployee() {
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
        { key: 'employee_name', label: 'Name', visible: true, disabled: true },
        { key: 'gross_sales', label: 'Gross sales', visible: true },
        { key: 'refunds', label: 'Refunds', visible: true },
        { key: 'discounts', label: 'Discounts', visible: true },
        { key: 'net_sales', label: 'Net sales', visible: true },
        { key: 'receipts', label: 'Receipts', visible: true },
        { key: 'average_sale', label: 'Average sale', visible: true },
        { key: 'customers_signed_up', label: 'Customers signed up', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_by_employee');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_by_employee', JSON.stringify(updated));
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
                if (['receipts', 'customers_signed_up'].includes(c.key)) return Number(val || 0);
                if (['gross_sales', 'refunds', 'discounts', 'net_sales', 'average_sale'].includes(c.key)) {
                    return Number(val || 0).toFixed(2);
                }
                return val || '';
            }
        }));

        const filename = `Sales_By_Employee_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, salesData || []);
    };

    const [selectedEmp, setSelectedEmp] = useState(null);
    const [empDetailData, setEmpDetailData] = useState(null);
    const [loadingEmpDetail, setLoadingEmpDetail] = useState(false);

    const handleRowClick = async (emp) => {
        setSelectedEmp(emp);
        setLoadingEmpDetail(true);
        try {
            const queryParams = new URLSearchParams({
                startDate,
                endDate,
                employeeName: emp.employee_name || ''
            });
            if (emp.user_id) queryParams.append('employeeId', emp.user_id);
            if (branchId !== 'all') queryParams.append('branchId', branchId);

            const res = await fetch(`/api/reports/sales-by-employee/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setEmpDetailData(data);
            } else {
                setEmpDetailData({ orders: [] });
            }
        } catch (e) {
            console.error('Error fetching employee detail', e);
            setEmpDetailData({ orders: [] });
        } finally {
            setLoadingEmpDetail(false);
        }
    };

    const handleExportEmpExcel = () => {
        if (!selectedEmp) return;
        const filename = `Employee_Detail_${(selectedEmp.employee_name || 'Staff').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        const orders = empDetailData?.orders || [];
        
        if (orders.length > 0) {
            exportToCSV(filename, [
                { label: 'Receipt / Order #', key: 'id', format: (val, row) => row.order_number || `#${row.id || val}` },
                { label: 'Date & Time', key: 'created_at', format: (val) => val ? new Date(val).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (val) => val || '-' },
                { label: 'Status', key: 'status', format: (val) => String(val || '').toUpperCase() },
                { label: 'Payment Method', key: 'payment_method', format: (val) => val || 'Cash' },
                { label: 'Gross Amount (PHP)', key: 'gross_amount', format: (val) => Number(val || 0).toFixed(2) },
                { label: 'Discount Amount (PHP)', key: 'discount_amount', format: (val) => Number(val || 0).toFixed(2) },
                { label: 'Net Amount (PHP)', key: 'net_amount', format: (val) => Number(val || 0).toFixed(2) }
            ], orders);
        } else {
            exportToCSV(filename, [
                { label: 'Employee Name', key: 'employee_name' },
                { label: 'Receipts Handled', key: 'receipts' },
                { label: 'Gross Sales', key: 'gross_sales' },
                { label: 'Refunds', key: 'refunds' },
                { label: 'Discounts', key: 'discounts' },
                { label: 'Net Sales', key: 'net_sales' },
                { label: 'Average Sale', key: 'average_sale' }
            ], [selectedEmp]);
        }
    };

    const handlePrintEmpPDF = () => {
        if (!selectedEmp) return;
        const orders = empDetailData?.orders || [];
        printReportPDF({
            title: `Staff Sales Performance: ${selectedEmp.employee_name}`,
            subtitle: `Silingan Gastro POS - Individual Audit (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Employee', value: selectedEmp.employee_name },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Receipts Handled', value: String(selectedEmp.receipts) },
                { label: 'Average Sale', value: formatCurrency(selectedEmp.average_sale) },
                { label: 'Gross Sales', value: formatCurrency(selectedEmp.gross_sales) },
                { label: 'Total Net Sales', value: formatCurrency(selectedEmp.net_sales) }
            ],
            columns: [
                { label: 'Order #', key: 'id', format: (v, r) => r.order_number || `#${r.id || v}` },
                { label: 'Date & Time', key: 'created_at', format: (v) => v ? new Date(v).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (v) => v || '-' },
                { label: 'Status', key: 'status', format: (v) => String(v || '').toUpperCase() },
                { label: 'Payment', key: 'payment_method', format: (v) => v || 'Cash' },
                { label: 'Gross', key: 'gross_amount', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'Net', key: 'net_amount', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` }
            ],
            rows: orders,
            totals: [
                { label: 'Total Receipts Handled', value: String(selectedEmp.receipts) },
                { label: 'Gross Sales Handled', value: formatCurrency(selectedEmp.gross_sales) },
                { label: 'Discounts Given', value: formatCurrency(selectedEmp.discounts) },
                { label: 'Net Sales Handled', value: formatCurrency(selectedEmp.net_sales), isBold: true }
            ]
        });
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByEmployee();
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

    const fetchSalesByEmployee = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-employee', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by employee", error);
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
                                    {isColVisible('employee_name') && <th className="px-6 py-4 font-semibold">Name</th>}
                                    {isColVisible('gross_sales') && <th className="px-6 py-4 font-semibold text-right">Gross sales</th>}
                                    {isColVisible('refunds') && <th className="px-6 py-4 font-semibold text-right">Refunds</th>}
                                    {isColVisible('discounts') && <th className="px-6 py-4 font-semibold text-right">Discounts</th>}
                                    {isColVisible('net_sales') && <th className="px-6 py-4 font-semibold text-right">Net sales</th>}
                                    {isColVisible('receipts') && <th className="px-6 py-4 font-semibold text-right">Receipts</th>}
                                    {isColVisible('average_sale') && <th className="px-6 py-4 font-semibold text-right">Average sale</th>}
                                    {isColVisible('customers_signed_up') && <th className="px-6 py-4 font-semibold text-right">Customers signed up</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan={columns.filter(c => c.visible).length || 8} className="px-6 py-16 text-center">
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
                                            title="Click to view receipts and tickets served by this employee, download PDF or Excel"
                                        >
                                            {isColVisible('employee_name') && (
                                                <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                    <span>{row.employee_name}</span>
                                                    <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                                </td>
                                            )}
                                            {isColVisible('gross_sales') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_sales)}</td>}
                                            {isColVisible('refunds') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.refunds)}</td>}
                                            {isColVisible('discounts') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.discounts)}</td>}
                                            {isColVisible('net_sales') && <td className="px-6 py-4 text-right text-white font-bold">{formatCurrency(row.net_sales)}</td>}
                                            {isColVisible('receipts') && <td className="px-6 py-4 text-right text-white font-bold">{row.receipts}</td>}
                                            {isColVisible('average_sale') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.average_sale)}</td>}
                                            {isColVisible('customers_signed_up') && <td className="px-6 py-4 text-right text-white">{row.customers_signed_up}</td>}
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

            {/* Employee Detail Modal */}
            {selectedEmp && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass-panel w-full max-w-5xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden border border-white/10 shadow-2xl animate-fade-in-up">
                        {/* Modal Header */}
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <User size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span>{selectedEmp.employee_name}</span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Staff sales audit and order transactions from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintEmpPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportEmpExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedEmp(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-6 flex-1">
                            {/* Summary Metrics */}
                            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Receipts Count</span>
                                    <span className="text-base font-black text-white mt-1 block">{selectedEmp.receipts}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Sales</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedEmp.gross_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Discounts Given</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedEmp.discounts)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Net Sales</span>
                                    <span className="text-base font-black text-butterscotch mt-1 block">{formatCurrency(selectedEmp.net_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Average Ticket</span>
                                    <span className="text-base font-black text-emerald-400 mt-1 block">{formatCurrency(selectedEmp.average_sale)}</span>
                                </div>
                            </div>

                            {loadingEmpDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading employee orders and receipts...</span>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                            Orders Handled ({empDetailData?.orders?.length || 0})
                                        </h4>
                                        <span className="text-[11px] text-gray-500">Every receipt transacted by {selectedEmp.employee_name}</span>
                                    </div>

                                    <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Order / Receipt</th>
                                                    <th className="px-4 py-3 font-semibold">Date & Time</th>
                                                    <th className="px-4 py-3 font-semibold">Ticket / Table</th>
                                                    <th className="px-4 py-3 font-semibold">Payment</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Gross</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Discount</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Net Sales</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/5">
                                                {(!empDetailData?.orders || empDetailData.orders.length === 0) ? (
                                                    <tr>
                                                        <td colSpan="7" className="px-4 py-8 text-center text-gray-500">
                                                            No orders recorded for this staff member in this date range.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    empDetailData.orders.map((ord, i) => (
                                                        <tr key={i} className="hover:bg-white/5 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-white">{ord.order_number || `#${ord.id}`}</td>
                                                            <td className="px-4 py-3 text-gray-400">
                                                                {new Date(ord.created_at).toLocaleString()}
                                                            </td>
                                                            <td className="px-4 py-3 text-gray-300">{ord.ticket_name || '-'}</td>
                                                            <td className="px-4 py-3">
                                                                <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-gray-300 text-[10px] uppercase font-semibold">
                                                                    {ord.payment_method || 'Cash'}
                                                                </span>
                                                            </td>
                                                            <td className="px-4 py-3 text-right text-gray-300">₱{Number(ord.gross_amount || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right text-gray-400">₱{Number(ord.discount_amount || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right font-bold text-butterscotch">
                                                                ₱{Number(ord.net_amount || 0).toFixed(2)}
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
                            <span>Silingan Gastro POS Staff Audit</span>
                            <button
                                onClick={() => setSelectedEmp(null)}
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
