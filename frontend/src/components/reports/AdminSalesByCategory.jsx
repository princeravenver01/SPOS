import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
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
    Folder
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesByCategory() {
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
        { key: 'category_name', label: 'Category', visible: true, disabled: true },
        { key: 'items_sold', label: 'Items sold', visible: true },
        { key: 'gross_sales', label: 'Gross sales', visible: true },
        { key: 'discounts', label: 'Discounts', visible: true },
        { key: 'net_sales', label: 'Net sales', visible: true },
        { key: 'cogs', label: 'Cost of goods', visible: true },
        { key: 'gross_profit', label: 'Gross profit', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_by_category');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_by_category', JSON.stringify(updated));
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
                if (c.key === 'items_sold') return Number(val || 0);
                if (['net_sales', 'cogs', 'gross_profit'].includes(c.key)) {
                    return Number(val || 0).toFixed(2);
                }
                return val || 'Uncategorized';
            }
        }));

        const filename = `Sales_By_Category_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, salesData || []);
    };

    const [selectedCategory, setSelectedCategory] = useState(null);
    const [categoryDetailData, setCategoryDetailData] = useState(null);
    const [loadingCategoryDetail, setLoadingCategoryDetail] = useState(false);

    const handleRowClick = async (category) => {
        setSelectedCategory(category);
        setLoadingCategoryDetail(true);
        try {
            const queryParams = new URLSearchParams({
                startDate,
                endDate,
                categoryName: category.category_name || ''
            });
            if (employeeId !== 'all') queryParams.append('employeeId', employeeId);
            if (branchId !== 'all') queryParams.append('branchId', branchId);

            const res = await fetch(`/api/reports/sales-by-category/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setCategoryDetailData(data);
            } else {
                setCategoryDetailData({ items: [] });
            }
        } catch (e) {
            console.error('Error fetching category detail', e);
            setCategoryDetailData({ items: [] });
        } finally {
            setLoadingCategoryDetail(false);
        }
    };

    const handleExportCategoryExcel = () => {
        if (!selectedCategory) return;
        const filename = `Category_Detail_${(selectedCategory.category_name || 'Category').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        const items = categoryDetailData?.items || [];
        
        if (items.length > 0) {
            exportToCSV(filename, [
                { label: 'Product Name', key: 'item_name' },
                { label: 'Units Sold', key: 'quantity', format: v => Number(v || 0) },
                { label: 'Unit Price (PHP)', key: 'price', format: v => Number(v || 0).toFixed(2) },
                { label: 'Net Sales (PHP)', key: 'total_amount', format: v => Number(v || 0).toFixed(2) },
                { label: 'COGS (PHP)', key: 'cogs', format: v => Number(v || 0).toFixed(2) },
                { label: 'Gross Profit (PHP)', key: 'gross_profit', format: v => Number(v || 0).toFixed(2) }
            ], items);
        } else {
            exportToCSV(filename, [
                { label: 'Category', key: 'category_name' },
                { label: 'Items Sold', key: 'items_sold' },
                { label: 'Net Sales', key: 'net_sales' },
                { label: 'COGS', key: 'cogs' },
                { label: 'Gross Profit', key: 'gross_profit' }
            ], [selectedCategory]);
        }
    };

    const handlePrintCategoryPDF = () => {
        if (!selectedCategory) return;
        const items = categoryDetailData?.items || [];
        printReportPDF({
            title: `Category Sales Detail: ${selectedCategory.category_name}`,
            subtitle: `Silingan Gastro POS - Breakdown Analysis (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Category', value: selectedCategory.category_name },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Total Units Sold', value: String(selectedCategory.items_sold) },
                { label: 'Net Sales', value: formatCurrency(selectedCategory.net_sales) },
                { label: 'Gross Profit', value: formatCurrency(selectedCategory.gross_profit) }
            ],
            columns: [
                { label: 'Product Name', key: 'item_name' },
                { label: 'Qty Sold', key: 'quantity', align: 'center' },
                { label: 'Unit Price', key: 'price', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'Net Sales', key: 'total_amount', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'COGS', key: 'cogs', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'Profit', key: 'gross_profit', align: 'right', format: v => `₱${Number(v || 0).toFixed(2)}` }
            ],
            rows: items,
            totals: [
                { label: 'Category Items Sold', value: String(selectedCategory.items_sold) },
                { label: 'Category Net Sales', value: formatCurrency(selectedCategory.net_sales) },
                { label: 'Category Cost (COGS)', value: formatCurrency(selectedCategory.cogs) },
                { label: 'Category Gross Profit', value: formatCurrency(selectedCategory.gross_profit), isBold: true }
            ]
        });
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByCategory();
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

    const fetchSalesByCategory = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-category', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by category", error);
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
                                    {isColVisible('category_name') && <th className="px-6 py-4 font-semibold">Category</th>}
                                    {isColVisible('items_sold') && <th className="px-6 py-4 font-semibold text-right">Items sold</th>}
                                    {isColVisible('gross_sales') && <th className="px-6 py-4 font-semibold text-right">Gross sales</th>}
                                    {isColVisible('discounts') && <th className="px-6 py-4 font-semibold text-right">Discounts</th>}
                                    {isColVisible('net_sales') && <th className="px-6 py-4 font-semibold text-right">Net sales</th>}
                                    {isColVisible('cogs') && <th className="px-6 py-4 font-semibold text-right">Cost of goods</th>}
                                    {isColVisible('gross_profit') && <th className="px-6 py-4 font-semibold text-right">Gross profit</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan={columns.filter(c => c.visible).length || 5} className="px-6 py-16 text-center">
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
                                            title="Click to view items sold in this category, download PDF or Excel"
                                        >
                                            {isColVisible('category_name') && (
                                                <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                    <span>{row.category_name}</span>
                                                    <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                                </td>
                                            )}
                                            {isColVisible('items_sold') && <td className="px-6 py-4 text-right text-white font-bold">{row.items_sold}</td>}
                                            {isColVisible('gross_sales') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_sales)}</td>}
                                            {isColVisible('discounts') && <td className="px-6 py-4 text-right text-amber-400/90 font-medium">{formatCurrency(row.discounts)}</td>}
                                            {isColVisible('net_sales') && <td className="px-6 py-4 text-right text-white font-semibold">{formatCurrency(row.net_sales)}</td>}
                                            {isColVisible('cogs') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.cogs)}</td>}
                                            {isColVisible('gross_profit') && <td className="px-6 py-4 text-right text-white text-emerald-400 font-bold">{formatCurrency(row.gross_profit)}</td>}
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

            {/* Category Detail Modal */}
            {selectedCategory && createPortal(
                <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
                    <div className="bg-[#18191c] w-full max-w-5xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden border border-white/20 shadow-2xl animate-fade-in-up">
                        {/* Modal Header */}
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-[#25282e]">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <Folder size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span>{selectedCategory.category_name}</span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Category products sold & profit margins from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintCategoryPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportCategoryExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedCategory(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-[#18191c]">
                            {/* Summary Metrics */}
                            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Total Units Sold</span>
                                    <span className="text-base font-black text-white mt-1 block">{selectedCategory.items_sold}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Sales</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedCategory.gross_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Discounts</span>
                                    <span className="text-base font-black text-amber-400 mt-1 block">{formatCurrency(selectedCategory.discounts)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Net Sales</span>
                                    <span className="text-base font-black text-butterscotch mt-1 block">{formatCurrency(selectedCategory.net_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Cost (COGS)</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedCategory.cogs)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Profit</span>
                                    <span className="text-base font-black text-emerald-400 mt-1 block">{formatCurrency(selectedCategory.gross_profit)}</span>
                                </div>
                            </div>

                            {loadingCategoryDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading items in this category...</span>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                            Products in this Category ({categoryDetailData?.items?.length || 0})
                                        </h4>
                                        <span className="text-[11px] text-gray-500">Ranked by sales volume</span>
                                    </div>

                                    <div className="border border-white/10 rounded-2xl overflow-hidden bg-[#15171a]">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-[#25282e] text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Product Name</th>
                                                    <th className="px-4 py-3 font-semibold text-center">Qty Sold</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Unit Price</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Gross Sales</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Discount</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Net Sales</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Cost (COGS)</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Gross Profit</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/5">
                                                {(!categoryDetailData?.items || categoryDetailData.items.length === 0) ? (
                                                    <tr>
                                                        <td colSpan="8" className="px-4 py-8 text-center text-gray-500">
                                                            No items recorded for this category in this date range.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    categoryDetailData.items.map((it, i) => (
                                                        <tr key={i} className="hover:bg-white/5 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-white">{it.item_name}</td>
                                                            <td className="px-4 py-3 text-center text-white font-bold">{it.quantity}</td>
                                                            <td className="px-4 py-3 text-right text-gray-300">₱{Number(it.price || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right text-gray-300">₱{Number(it.gross_amount || (it.quantity * it.price) || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right text-amber-400/90 font-medium">
                                                                {Number(it.discount_amount || 0) > 0 ? `-₱${Number(it.discount_amount).toFixed(2)}` : '₱0.00'}
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-bold text-butterscotch">
                                                                ₱{Number(it.total_amount || 0).toFixed(2)}
                                                            </td>
                                                            <td className="px-4 py-3 text-right text-gray-300">
                                                                ₱{Number(it.cogs || 0).toFixed(2)}
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-bold text-emerald-400">
                                                                ₱{Number(it.gross_profit || 0).toFixed(2)}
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
                        <div className="p-4 border-t border-white/10 flex justify-between items-center bg-[#15171a] text-xs text-gray-400">
                            <span>Silingan Gastro POS Category Detail</span>
                            <button
                                onClick={() => setSelectedCategory(null)}
                                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold transition-colors cursor-pointer"
                            >
                                Close Detail
                            </button>
                        </div>
                    </div>
                </div>,
                document.body
            )}
        </AdminLayout>
    );
}
