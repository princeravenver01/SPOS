import React, { useState, useEffect } from 'react';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight,
    User,
    Receipt,
    Download,
    FileText,
    Eye,
    X,
    Scale
} from 'lucide-react';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminTaxes() {
    const [salesData, setSalesData] = useState([]);
    const [summary, setSummary] = useState({
        taxableSales: 0,
        nonTaxableSales: 0,
        totalNetSales: 0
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
    const [selectedTax, setSelectedTax] = useState(null);

    const handleRowClick = (tax) => {
        setSelectedTax(tax);
    };

    const handleExportTaxExcel = () => {
        if (!selectedTax) return;
        const filename = `Tax_${(selectedTax.tax_name || 'Tax').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        exportToCSV(filename, [
            { label: 'Tax Name', key: 'tax_name' },
            { label: 'Tax Rate (%)', key: 'tax_rate', format: v => `${v}%` },
            { label: 'Taxable Sales (PHP)', key: 'taxable_sales', format: v => Number(v || 0).toFixed(2) },
            { label: 'Tax Collected (PHP)', key: 'tax_amount', format: v => Number(v || 0).toFixed(2) }
        ], [selectedTax]);
    };

    const handlePrintTaxPDF = () => {
        if (!selectedTax) return;
        printReportPDF({
            title: `Tax Assessment: ${selectedTax.tax_name}`,
            subtitle: `Silingan Gastro POS - Tax Audit (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Tax Name', value: selectedTax.tax_name },
                { label: 'Tax Rate', value: `${selectedTax.tax_rate}%` },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Taxable Sales Base', value: formatCurrency(selectedTax.taxable_sales) },
                { label: 'Tax Collected', value: formatCurrency(selectedTax.tax_amount) }
            ],
            columns: [
                { label: 'Tax Description', key: 'tax_name' },
                { label: 'Rate', key: 'tax_rate', align: 'center', format: v => `${v}%` },
                { label: 'Taxable Sales', key: 'taxable_sales', align: 'right', format: v => formatCurrency(v) },
                { label: 'Tax Collected', key: 'tax_amount', align: 'right', format: v => formatCurrency(v) }
            ],
            rows: [selectedTax],
            totals: [
                { label: 'Total Tax Collected', value: formatCurrency(selectedTax.tax_amount), isBold: true }
            ]
        });
    };

    const handleExport = () => {
        const filename = `Taxes_Report_${startDate}_to_${endDate}`;
        exportToCSV(filename, [
            { label: 'Tax Name', key: 'tax_name' },
            { label: 'Tax Rate (%)', key: 'tax_rate', format: v => `${v}%` },
            { label: 'Taxable Sales (PHP)', key: 'taxable_sales', format: v => Number(v || 0).toFixed(2) },
            { label: 'Tax Collected (PHP)', key: 'tax_amount', format: v => Number(v || 0).toFixed(2) }
        ], salesData || []);
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchTaxes();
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

    const fetchTaxes = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/taxes', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);
                    setSalesData(data.tableData);
                    setSummary(data.summary || {
                        taxableSales: 0,
                        nonTaxableSales: 0,
                        totalNetSales: 0
                    });
                }
            }
        } catch (error) {
            console.error("Failed to fetch taxes", error);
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

                {/* Summary Ribbon */}
                <div className="grid grid-cols-3 gap-6">
                    <div className="glass-panel p-6 rounded-xl flex flex-col items-center justify-center text-center relative overflow-hidden">
                        <h4 className="text-sm text-gray-400 mb-2 z-10">Taxable sales</h4>
                        <p className="text-3xl font-bold text-white z-10">{formatCurrency(summary.taxableSales)}</p>
                        <div className="absolute right-0 top-1/2 -translate-y-1/2 w-32 h-32 bg-white/5 rounded-full blur-2xl -z-0"></div>
                    </div>
                    <div className="glass-panel p-6 rounded-xl flex flex-col items-center justify-center text-center relative overflow-hidden">
                        <h4 className="text-sm text-gray-400 mb-2 z-10">Non-taxable sales</h4>
                        <p className="text-3xl font-bold text-white z-10">{formatCurrency(summary.nonTaxableSales)}</p>
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-32 h-32 bg-white/5 rounded-full blur-2xl -z-0"></div>
                    </div>
                    <div className="glass-panel p-6 rounded-xl flex flex-col items-center justify-center text-center relative overflow-hidden">
                        <h4 className="text-sm text-gray-400 mb-2 z-10">Total net sales</h4>
                        <p className="text-3xl font-bold text-white z-10">{formatCurrency(summary.totalNetSales)}</p>
                        <div className="absolute left-0 top-1/2 -translate-y-1/2 w-32 h-32 bg-white/5 rounded-full blur-2xl -z-0"></div>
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
                        <span className="font-semibold text-white tracking-wide text-sm">TAX ASSESSMENT SUMMARY</span>
                        <button
                            onClick={handleExport}
                            className="flex items-center gap-2 px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-medium transition-colors"
                        >
                            <Download size={14} /> Export CSV
                        </button>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    <th className="px-6 py-4 font-semibold">Tax name</th>
                                    <th className="px-6 py-4 font-semibold text-right">Tax rate</th>
                                    <th className="px-6 py-4 font-semibold text-right">Taxable sales</th>
                                    <th className="px-6 py-4 font-semibold text-right">Tax amount</th>
                                    <th className="px-6 py-4 font-semibold text-center w-24">Action</th>
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan="5" className="px-6 py-16 text-center">
                                            <div className="flex flex-col items-center justify-center text-gray-500">
                                                <div className="w-20 h-20 bg-white/5 rounded-full flex items-center justify-center mb-4">
                                                    <Receipt size={40} className="text-gray-400" />
                                                </div>
                                                <p className="text-lg font-medium text-gray-400 mb-1">No data to display</p>
                                                <p className="text-sm">There are no taxable sales in the selected time period</p>
                                            </div>
                                        </td>
                                    </tr>
                                ) : (
                                    salesData.map((row, idx) => (
                                        <tr 
                                            key={idx} 
                                            onClick={() => handleRowClick(row)}
                                            className="border-b border-white/5 hover:bg-white/10 cursor-pointer transition-colors group"
                                        >
                                            <td className="px-6 py-4 font-medium text-white group-hover:text-butterscotch transition-colors">{row.tax_name}</td>
                                            <td className="px-6 py-4 text-right text-white">{row.tax_rate}%</td>
                                            <td className="px-6 py-4 text-right text-white">{formatCurrency(row.taxable_sales)}</td>
                                            <td className="px-6 py-4 text-right text-butterscotch font-bold">{formatCurrency(row.tax_amount)}</td>
                                            <td className="px-6 py-4 text-center">
                                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-butterscotch/10 text-butterscotch text-xs font-medium group-hover:bg-butterscotch group-hover:text-black transition-colors">
                                                    <Eye size={13} /> View
                                                </span>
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

                {/* Tax Detail Modal */}
                {selectedTax && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
                        <div className="bg-[#18191c] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                            {/* Modal Header */}
                            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-butterscotch/10 text-butterscotch rounded-xl">
                                        <Scale size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-white">{selectedTax.tax_name}</h3>
                                        <p className="text-xs text-gray-400 mt-0.5">Tax Period: {startDate} to {endDate}</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={handleExportTaxExcel}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#107c41]/20 hover:bg-[#107c41]/30 border border-[#107c41]/40 text-[#2dd4bf] rounded-lg text-xs font-medium transition-colors"
                                        title="Export Excel"
                                    >
                                        <Download size={14} /> Excel
                                    </button>
                                    <button 
                                        onClick={handlePrintTaxPDF}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-medium transition-colors"
                                        title="Download PDF"
                                    >
                                        <FileText size={14} /> PDF
                                    </button>
                                    <button 
                                        onClick={() => setSelectedTax(null)}
                                        className="p-1.5 text-gray-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors ml-2"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>
                            </div>

                            {/* Modal Body */}
                            <div className="p-6 overflow-y-auto space-y-6">
                                <div className="grid grid-cols-2 gap-4">
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Tax Name</div>
                                        <div className="text-lg font-bold text-white mt-1">{selectedTax.tax_name}</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Configured Rate</div>
                                        <div className="text-lg font-bold text-butterscotch mt-1">{selectedTax.tax_rate}%</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Total Taxable Sales Base</div>
                                        <div className="text-lg font-bold text-white mt-1">{formatCurrency(selectedTax.taxable_sales)}</div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Total Tax Collected</div>
                                        <div className="text-lg font-bold text-emerald-400 mt-1">{formatCurrency(selectedTax.tax_amount)}</div>
                                    </div>
                                </div>

                                <div className="bg-black/30 rounded-xl p-4 border border-white/5 space-y-3">
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Audit & Calculation Summary</h4>
                                    <div className="flex justify-between text-sm py-1 border-b border-white/5 text-gray-300">
                                        <span>Gross Taxable Turnover:</span>
                                        <span className="font-mono text-white">{formatCurrency(selectedTax.taxable_sales)}</span>
                                    </div>
                                    <div className="flex justify-between text-sm py-1 border-b border-white/5 text-gray-300">
                                        <span>Applied Rate:</span>
                                        <span className="font-mono text-white">{selectedTax.tax_rate}%</span>
                                    </div>
                                    <div className="flex justify-between text-base py-2 font-bold text-butterscotch">
                                        <span>Total Net Remittance Due:</span>
                                        <span className="font-mono">{formatCurrency(selectedTax.tax_amount)}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 border-t border-white/10 flex justify-end gap-3 bg-white/[0.02]">
                                <button
                                    onClick={() => setSelectedTax(null)}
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
