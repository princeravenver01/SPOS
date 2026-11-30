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
    Layers
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesByModifier() {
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
        { key: 'modifier', label: 'Modifier', visible: true, disabled: true },
        { key: 'quantity', label: 'Quantity sold', visible: true },
        { key: 'gross_sales', label: 'Gross sales', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_by_modifier');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_by_modifier', JSON.stringify(updated));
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
                if (c.key === 'quantity') return Number(val || 0);
                if (c.key === 'gross_sales') return Number(val || 0).toFixed(2);
                return val || '';
            }
        }));

        const filename = `Sales_By_Modifier_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, salesData || []);
    };

    const [selectedMod, setSelectedMod] = useState(null);
    const [modDetailData, setModDetailData] = useState(null);
    const [loadingModDetail, setLoadingModDetail] = useState(false);

    const handleRowClick = async (mod) => {
        setSelectedMod(mod);
        setLoadingModDetail(true);
        try {
            const queryParams = new URLSearchParams({
                startDate,
                endDate,
                modifierName: mod.modifier || ''
            });
            if (employeeId !== 'all') queryParams.append('employeeId', employeeId);
            if (branchId !== 'all') queryParams.append('branchId', branchId);
            const res = await fetch(`/api/reports/sales-by-modifier/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setModDetailData(data);
            } else {
                setModDetailData({ transactions: [] });
            }
        } catch (e) {
            setModDetailData({ transactions: [] });
        } finally {
            setLoadingModDetail(false);
        }
    };

    const handleExportModExcel = () => {
        if (!selectedMod) return;
        const filename = `Modifier_${(selectedMod.modifier || 'Modifier').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        exportToCSV(filename, [
            { label: 'Modifier Name', key: 'modifier' },
            { label: 'Quantity Sold', key: 'quantity' },
            { label: 'Gross Sales (PHP)', key: 'gross_sales', format: v => Number(v || 0).toFixed(2) }
        ], [selectedMod]);
    };

    const handlePrintModPDF = () => {
        if (!selectedMod) return;
        printReportPDF({
            title: `Modifier Sales Detail: ${selectedMod.modifier}`,
            subtitle: `Silingan Gastro POS - Item Add-on Report (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Modifier', value: selectedMod.modifier },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Units Sold', value: String(selectedMod.quantity) },
                { label: 'Gross Sales', value: formatCurrency(selectedMod.gross_sales) }
            ],
            columns: [
                { label: 'Modifier Name', key: 'modifier' },
                { label: 'Quantity Sold', key: 'quantity', align: 'center' },
                { label: 'Gross Sales', key: 'gross_sales', align: 'right', format: v => formatCurrency(v) }
            ],
            rows: [selectedMod],
            totals: [
                { label: 'Total Gross Sales', value: formatCurrency(selectedMod.gross_sales), isBold: true }
            ]
        });
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByModifier();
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

    const fetchSalesByModifier = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-modifier', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by modifier", error);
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
                                    {isColVisible('modifier') && <th className="px-6 py-4 font-semibold">Modifier</th>}
                                    {isColVisible('quantity') && <th className="px-6 py-4 font-semibold text-center">Quantity sold</th>}
                                    {isColVisible('gross_sales') && <th className="px-6 py-4 font-semibold text-right">Gross sales</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan={columns.filter(c => c.visible).length || 3} className="px-6 py-16 text-center">
                                            <div className="flex flex-col items-center justify-center text-gray-500">
                                                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-4">
                                                    <Receipt size={40} className="text-gray-400" />
                                                </div>
                                                <p className="text-lg font-medium text-gray-400 mb-1">No data to display</p>
                                                <p className="text-sm">There are no sales with modifiers applied in the selected time period</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    salesData.map((row, idx) => (
                                        <tr 
                                            key={idx} 
                                            onClick={() => handleRowClick(row)}
                                            className="border-b border-white/5 hover:bg-butterscotch/10 transition-colors cursor-pointer group"
                                            title="Click to view modifier detail, download PDF or Excel"
                                        >
                                            {isColVisible('modifier') && (
                                                <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                    <span>{row.modifier}</span>
                                                    <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                                </td>
                                            )}
                                            {isColVisible('quantity') && <td className="px-6 py-4 text-center text-white font-bold">{row.quantity}</td>}
                                            {isColVisible('gross_sales') && <td className="px-6 py-4 text-right text-white font-bold text-butterscotch">{formatCurrency(row.gross_sales)}</td>}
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

            {/* Modifier Detail Modal */}
            {selectedMod && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="glass-panel w-full max-w-2xl max-h-[90vh] rounded-2xl flex flex-col overflow-hidden border border-white/10 shadow-2xl animate-fade-in-up">
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <Layers size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span>{selectedMod.modifier}</span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Modifier utilization breakdown from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintModPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportModExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedMod(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        <div className="p-6 overflow-y-auto space-y-6 flex-1">
                            <div className="grid grid-cols-2 gap-4">
                                <div className="p-4 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-xs text-gray-400 uppercase font-semibold block">Total Qty Sold</span>
                                    <span className="text-2xl font-black text-white mt-1 block">{selectedMod.quantity}</span>
                                </div>
                                <div className="p-4 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-xs text-gray-400 uppercase font-semibold block">Gross Sales Collected</span>
                                    <span className="text-2xl font-black text-butterscotch mt-1 block">{formatCurrency(selectedMod.gross_sales)}</span>
                                </div>
                            </div>
                        </div>

                        <div className="p-4 border-t border-white/10 flex justify-between items-center bg-black/40 text-xs text-gray-400">
                            <span>Silingan Gastro POS Modifier Analysis</span>
                            <button
                                onClick={() => setSelectedMod(null)}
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
