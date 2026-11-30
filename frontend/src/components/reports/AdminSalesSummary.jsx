import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { 
    Calendar, 
    ChevronLeft, 
    ChevronRight, 
    Download, 
    Info, 
    User,
    FileText,
    Receipt,
    Columns,
    FileSpreadsheet,
    Printer,
    X,
    Eye
} from 'lucide-react';
import { 
    LineChart, 
    Line, 
    XAxis, 
    YAxis, 
    CartesianGrid, 
    Tooltip, 
    ResponsiveContainer,
    ReferenceDot
} from 'recharts';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

export default function AdminSalesSummary() {
    const [salesData, setSalesData] = useState({
        totals: {
            gross_sales: 0,
            refunds: 0,
            discounts: 0,
            net_sales: 0,
            gross_profit: 0
        },
        chartData: []
    });
    const [loading, setLoading] = useState(true);
    const [hasData, setHasData] = useState(false);
    const [timeGrouping, setTimeGrouping] = useState('Days');
    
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
        { key: 'date', label: 'Date', visible: true, disabled: true },
        { key: 'gross_sales', label: 'Gross sales', visible: true },
        { key: 'refunds', label: 'Refunds', visible: true },
        { key: 'discounts', label: 'Discounts', visible: true },
        { key: 'net_sales', label: 'Net sales', visible: true },
        { key: 'cogs', label: 'Cost of goods', visible: true },
        { key: 'gross_profit', label: 'Gross profit', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_summary');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_summary', JSON.stringify(updated));
        } catch {}
    };

    const isColVisible = (key) => {
        const col = columns.find(c => c.key === key);
        return col ? col.visible : true;
    };

    // Daily Full Detail Modal State
    const [selectedDay, setSelectedDay] = useState(null); // The row data
    const [dayDetailData, setDayDetailData] = useState(null); // Full breakdown from API
    const [loadingDayDetail, setLoadingDayDetail] = useState(false);

    const handleRowClick = async (row) => {
        const rawDate = row.date;
        if (!rawDate) return;
        setSelectedDay(row);
        setLoadingDayDetail(true);
        setDayDetailData(null);
        try {
            const res = await fetch(appendReportParams('/api/reports/sales-summary/daily-detail', { date: rawDate, employeeId, branchId }));
            if (res.ok) {
                const data = await res.json();
                if (data.success) {
                    setDayDetailData(data);
                }
            }
        } catch (err) {
            console.error('Failed to fetch day detail', err);
        } finally {
            setLoadingDayDetail(false);
        }
    };

    const handleExportDayExcel = () => {
        if (!selectedDay) return;
        const targetDate = selectedDay.date;
        const rows = (dayDetailData?.orders && dayDetailData.orders.length > 0)
            ? dayDetailData.orders.map(o => ({
                order_number: o.order_number || `#${o.id}`,
                time: new Date(o.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                ticket_name: o.ticket_name || '-',
                cashier_name: o.cashier_name || 'Staff',
                branch_name: o.branch_name || '-',
                payment_method: o.payment_method || '-',
                gross_amount: Number(o.gross_amount || 0).toFixed(2),
                discount_amount: Number(o.discount_amount || 0).toFixed(2),
                refund_amount: Number(o.refund_amount || 0).toFixed(2),
                net_amount: Number(o.net_amount || 0).toFixed(2)
            }))
            : [{
                order_number: 'Daily Summary Total',
                time: '-',
                ticket_name: '-',
                cashier_name: '-',
                branch_name: '-',
                payment_method: '-',
                gross_amount: Number(selectedDay.gross_sales || 0).toFixed(2),
                discount_amount: Number(selectedDay.discounts || 0).toFixed(2),
                refund_amount: Number(selectedDay.refunds || 0).toFixed(2),
                net_amount: Number(selectedDay.net_sales || 0).toFixed(2)
            }];

        const cols = [
            { label: 'Order #', key: 'order_number' },
            { label: 'Time', key: 'time' },
            { label: 'Ticket / Table', key: 'ticket_name' },
            { label: 'Cashier', key: 'cashier_name' },
            { label: 'Branch', key: 'branch_name' },
            { label: 'Payment Method', key: 'payment_method' },
            { label: 'Gross Sales (PHP)', key: 'gross_amount' },
            { label: 'Discounts (PHP)', key: 'discount_amount' },
            { label: 'Refunds (PHP)', key: 'refund_amount' },
            { label: 'Net Sales (PHP)', key: 'net_amount' }
        ];

        exportToCSV(`Daily_Sales_Detail_${targetDate}`, cols, rows);
    };

    const handlePrintDayPDF = () => {
        if (!selectedDay) return;
        const targetDate = selectedDay.date;
        const dateFormatted = timeGrouping === 'Days' ? formatDate(selectedDay.date) : (selectedDay.displayDate || selectedDay.date);

        const summary = dayDetailData?.summary || {
            gross_sales: selectedDay.gross_sales,
            refunds: selectedDay.refunds,
            discounts: selectedDay.discounts,
            net_sales: selectedDay.net_sales,
            cogs: selectedDay.cogs,
            gross_profit: selectedDay.gross_profit
        };

        const ordersList = dayDetailData?.orders || [];
        const hasOrders = ordersList.length > 0;

        const columns = hasOrders ? [
            { label: 'Order #', key: 'order_number' },
            { label: 'Time', key: 'created_at', format: (v) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
            { label: 'Ticket / Table', key: 'ticket_name' },
            { label: 'Cashier', key: 'cashier_name' },
            { label: 'Branch', key: 'branch_name' },
            { label: 'Payment', key: 'payment_method' },
            { label: 'Gross', key: 'gross_amount', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` },
            { label: 'Net Sales', key: 'net_amount', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` }
        ] : [
            { label: 'Metric', key: 'metric' },
            { label: 'Amount', key: 'amount', align: 'right' }
        ];

        const rows = hasOrders ? ordersList : [
            { metric: 'Gross Sales', amount: formatCurrency(summary.gross_sales) },
            { metric: 'Refunds', amount: formatCurrency(summary.refunds) },
            { metric: 'Discounts', amount: formatCurrency(summary.discounts) },
            { metric: 'Net Sales', amount: formatCurrency(summary.net_sales) },
            { metric: 'Cost of Goods (COGS)', amount: formatCurrency(summary.cogs) },
            { metric: 'Gross Profit', amount: formatCurrency(summary.gross_profit) }
        ];

        const totals = [
            { label: 'Gross Sales', value: formatCurrency(summary.gross_sales) },
            { label: 'Refunds', value: `-${formatCurrency(summary.refunds)}` },
            { label: 'Discounts', value: `-${formatCurrency(summary.discounts)}` },
            { label: 'Net Sales', value: formatCurrency(summary.net_sales), isBold: true },
            { label: 'Cost of Goods (COGS)', value: formatCurrency(summary.cogs) },
            { label: 'Gross Profit', value: formatCurrency(summary.gross_profit), isBold: true }
        ];

        printReportPDF({
            title: `Daily Sales Report - ${dateFormatted}`,
            subtitle: `Silingan Gastro POS • Detailed Breakdown for ${targetDate}`,
            metadata: [
                { label: 'Report Date', value: dateFormatted },
                { label: 'Employee Filter', value: employeeId === 'all' ? 'All Employees' : (employees.find(e => String(e.id) === String(employeeId))?.name || employeeId) },
                { label: 'Total Orders', value: ordersList.length > 0 ? String(ordersList.length) : (summary.total_orders || '-') }
            ],
            columns,
            rows,
            totals
        });
    };

    const handleExport = () => {
        const visibleCols = columns.filter(c => c.visible).map(c => ({
            label: c.label,
            key: c.key,
            format: (val, row) => {
                if (c.key === 'date') {
                    return timeGrouping === 'Days' ? formatDate(row.date) : row.displayDate;
                }
                return val !== undefined && val !== null ? Number(val).toFixed(2) : '0.00';
            }
        }));

        const filename = `Sales_Summary_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, displayData);
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesSummary();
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

    const fetchSalesSummary = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-summary', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.chartData && data.chartData.length > 0);

                    // Generate all dates in range
                    const start = new Date(startDate);
                    const end = new Date(endDate);
                    const allDates = [];
                    
                    for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
                        allDates.push({
                            date: toManilaDateInput(dt),
                            gross_sales: 0,
                            refunds: 0,
                            discounts: 0,
                            net_sales: 0,
                            cogs: 0,
                            gross_profit: 0
                        });
                    }

                    // Merge with actual data
                    const mergedChartData = allDates.map(day => {
                        const actualData = data.chartData.find(d => d.date === day.date);
                        return actualData ? { ...day, ...actualData } : day;
                    });

                    setSalesData({
                        totals: data.totals,
                        chartData: mergedChartData
                    });
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales summary", error);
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

    const formatDate = (dateString) => {
        const options = { day: 'numeric', month: 'short' };
        return new Date(dateString).toLocaleDateString('en-GB', options);
    };

    const getGroupedData = () => {
        if (!salesData.chartData || salesData.chartData.length === 0) return [];
        if (timeGrouping === 'Days') return salesData.chartData;

        const grouped = {};
        salesData.chartData.forEach(day => {
            const d = new Date(day.date + 'T00:00:00'); // local time midnight
            let key;
            let displayDate;

            if (timeGrouping === 'Months') {
                key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                displayDate = d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
            } else if (timeGrouping === 'Weeks') {
                const dayOfWeek = d.getDay();
                const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1); // Monday start
                const weekStart = new Date(d);
                weekStart.setDate(diff);
                key = toManilaDateInput(weekStart);
                
                const weekEnd = new Date(weekStart);
                weekEnd.setDate(weekStart.getDate() + 6);
                
                displayDate = `${weekStart.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} - ${weekEnd.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
            }

            if (!grouped[key]) {
                grouped[key] = {
                    date: key,
                    displayDate: displayDate,
                    gross_sales: 0,
                    refunds: 0,
                    discounts: 0,
                    net_sales: 0,
                    cogs: 0,
                    gross_profit: 0
                };
            }

            grouped[key].gross_sales += Number(day.gross_sales);
            grouped[key].refunds += Number(day.refunds);
            grouped[key].discounts += Number(day.discounts);
            grouped[key].net_sales += Number(day.net_sales);
            grouped[key].cogs += Number(day.cogs);
            grouped[key].gross_profit += Number(day.gross_profit);
        });

        return Object.values(grouped);
    };

    const displayData = getGroupedData();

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

            {/* Metrics Cards */}
            <div className="grid grid-cols-5 gap-4">
                {[
                    { label: 'Gross sales', value: salesData.totals.gross_sales, color: 'border-butterscotch' },
                    { label: 'Refunds', value: salesData.totals.refunds, color: 'border-transparent' },
                    { label: 'Discounts', value: salesData.totals.discounts, color: 'border-transparent' },
                    { label: 'Net sales', value: salesData.totals.net_sales, color: 'border-transparent' },
                    { label: 'Gross profit', value: salesData.totals.gross_profit, color: 'border-transparent' }
                ].map((metric, idx) => (
                    <div key={idx} className={`glass-panel p-6 rounded-xl border-t-4 ${metric.color} flex flex-col justify-center items-center text-center relative hover:bg-white/5 transition-colors cursor-pointer`}>
                        <div className="flex items-center gap-2 mb-2">
                            <span className="text-sm text-gray-400">{metric.label}</span>
                            <Info size={14} className="text-gray-500 hover:text-white transition-colors" />
                        </div>
                        <h3 className="text-2xl font-bold text-white">{formatCurrency(metric.value)}</h3>
                        <p className="text-xs text-gray-500 mt-1">{formatCurrency(0)} (0%)</p>
                    </div>
                ))}
            </div>

            {/* Chart Area */}
            <div className="glass-panel p-6 rounded-xl flex-1 min-h-[400px] flex flex-col relative overflow-hidden">
                <div className="flex justify-between items-center mb-6 z-10">
                    <h3 className="text-lg font-semibold text-white">Gross sales</h3>
                    <div className="flex gap-4">
                        <select 
                            className="bg-charcoal border border-charcoal-light rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none cursor-pointer"
                            value={timeGrouping}
                            onChange={(e) => setTimeGrouping(e.target.value)}
                        >
                            <option value="Days">Days</option>
                            <option value="Weeks">Weeks</option>
                            <option value="Months">Months</option>
                        </select>
                    </div>
                </div>
                
                <div className="w-full h-[350px] relative z-10 mt-4">
                    {loading ? (
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                        </div>
                    ) : (
                        <ResponsiveContainer width="100%" height="100%">
                            <LineChart data={displayData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" vertical={false} />
                                <XAxis 
                                    dataKey={timeGrouping === 'Days' ? 'date' : 'displayDate'} 
                                    tickFormatter={timeGrouping === 'Days' ? formatDate : undefined} 
                                    stroke="rgba(255,255,255,0.3)" 
                                    tick={{ fill: '#9ca3af', fontSize: 12 }} 
                                    dy={10}
                                    angle={-45}
                                    textAnchor="end"
                                    height={60}
                                />
                                <YAxis 
                                    tickFormatter={(value) => `₱${value}`}
                                    stroke="rgba(255,255,255,0.3)" 
                                    tick={{ fill: '#9ca3af', fontSize: 12 }}
                                    allowDecimals={false}
                                    domain={[0, 'auto']}
                                />
                                <Tooltip 
                                    contentStyle={{ backgroundColor: '#1f2937', borderColor: '#374151', borderRadius: '0.5rem', color: '#fff' }}
                                    itemStyle={{ color: '#FBBD05' }}
                                    formatter={(value) => [formatCurrency(value), 'Gross Sales']}
                                    labelFormatter={(label) => timeGrouping === 'Days' ? formatDate(label) : label}
                                />
                                <Line 
                                    type="monotone" 
                                    dataKey="gross_sales" 
                                    stroke="#FBBD05" 
                                    strokeWidth={3}
                                    dot={{ fill: '#1f2937', stroke: '#FBBD05', strokeWidth: 2, r: 4 }}
                                    activeDot={{ r: 6, fill: '#FBBD05' }}
                                />
                            </LineChart>
                        </ResponsiveContainer>
                    )}
                </div>
                
                {/* Decorative background gradient */}
                <div className="absolute top-0 right-0 w-96 h-96 bg-butterscotch/5 rounded-full blur-3xl -z-0 pointer-events-none transform translate-x-1/2 -translate-y-1/2"></div>
            </div>

            {/* Data Table */}
            <div className="glass-panel rounded-xl overflow-hidden flex flex-col">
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
                    <table className="w-full text-left text-sm text-gray-400">
                        <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                            <tr>
                                {isColVisible('date') && <th className="px-6 py-4 font-semibold">Date</th>}
                                {isColVisible('gross_sales') && <th className="px-6 py-4 font-semibold text-right">Gross sales</th>}
                                {isColVisible('refunds') && <th className="px-6 py-4 font-semibold text-right">Refunds</th>}
                                {isColVisible('discounts') && <th className="px-6 py-4 font-semibold text-right">Discounts</th>}
                                {isColVisible('net_sales') && <th className="px-6 py-4 font-semibold text-right">Net sales</th>}
                                {isColVisible('cogs') && <th className="px-6 py-4 font-semibold text-right">Cost of goods</th>}
                                {isColVisible('gross_profit') && <th className="px-6 py-4 font-semibold text-right">Gross profit</th>}
                            </tr>
                        </thead>
                        <tbody>
                            {!hasData ? (
                                <tr>
                                    <td colSpan={columns.filter(c => c.visible).length || 7} className="px-6 py-16 text-center">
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
                                displayData.map((row, idx) => (
                                    <tr 
                                        key={idx} 
                                        onClick={() => handleRowClick(row)}
                                        className="border-b border-white/5 hover:bg-butterscotch/10 transition-colors cursor-pointer group"
                                        title="Click to view full detail, download PDF or Excel"
                                    >
                                        {isColVisible('date') && (
                                            <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                <span>{timeGrouping === 'Days' ? formatDate(row.date) : row.displayDate}</span>
                                                <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                            </td>
                                        )}
                                        {isColVisible('gross_sales') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_sales)}</td>}
                                        {isColVisible('refunds') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.refunds)}</td>}
                                        {isColVisible('discounts') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.discounts)}</td>}
                                        {isColVisible('net_sales') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.net_sales)}</td>}
                                        {isColVisible('cogs') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.cogs)}</td>}
                                        {isColVisible('gross_profit') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_profit)}</td>}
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

            {/* Daily Full Detail Modal */}
            {selectedDay && createPortal(
                <div 
                    className="fixed inset-0 z-[9999] bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
                    onClick={() => setSelectedDay(null)}
                >
                    <div 
                        className="bg-[#18191c] border border-white/20 rounded-3xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-[0_25px_70px_rgba(0,0,0,0.95)] overflow-hidden animate-fade-in-up"
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Header */}
                        <div className="p-6 border-b border-white/10 flex items-center justify-between bg-[#15171a]">
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="text-xl font-bold text-white tracking-wide">
                                        Sales Detail: {timeGrouping === 'Days' ? formatDate(selectedDay.date) : (selectedDay.displayDate || selectedDay.date)}
                                    </h3>
                                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-butterscotch/20 text-butterscotch border border-butterscotch/40 font-bold">
                                        {selectedDay.date}
                                    </span>
                                </div>
                                <p className="text-xs text-gray-400 mt-1">Comprehensive daily metrics, transactions and ordered items</p>
                            </div>

                            <div className="flex items-center gap-2.5">
                                <button
                                    onClick={handlePrintDayPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-sm active:scale-95"
                                    title="Download or Print as PDF"
                                >
                                    <Printer size={15} className="text-butterscotch" />
                                    <span>Download PDF</span>
                                </button>
                                <button
                                    onClick={handleExportDayExcel}
                                    className="px-3.5 py-2 rounded-xl bg-butterscotch hover:bg-[#e5aa00] text-black text-xs font-black transition-all flex items-center gap-1.5 cursor-pointer shadow-lg shadow-butterscotch/15 active:scale-95"
                                    title="Download as Excel/CSV"
                                >
                                    <FileSpreadsheet size={15} />
                                    <span>Export Excel</span>
                                </button>
                                <button 
                                    onClick={() => setSelectedDay(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                    aria-label="Close"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar bg-[#1c1e22]">
                            {/* Summary Metrics Cards */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Sales</span>
                                    <span className="text-sm font-bold text-white mt-1 block">
                                        {formatCurrency(dayDetailData?.summary?.gross_sales || selectedDay.gross_sales)}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Refunds</span>
                                    <span className="text-sm font-bold text-rose-400 mt-1 block">
                                        -{formatCurrency(dayDetailData?.summary?.refunds || selectedDay.refunds)}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Discounts</span>
                                    <span className="text-sm font-bold text-amber-400 mt-1 block">
                                        -{formatCurrency(dayDetailData?.summary?.discounts || selectedDay.discounts)}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Net Sales</span>
                                    <span className="text-sm font-black text-butterscotch mt-1 block">
                                        {formatCurrency(dayDetailData?.summary?.net_sales || selectedDay.net_sales)}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">COGS</span>
                                    <span className="text-sm font-bold text-gray-300 mt-1 block">
                                        {formatCurrency(dayDetailData?.summary?.cogs || selectedDay.cogs)}
                                    </span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-[#25282e] border border-white/10 shadow-md">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Profit</span>
                                    <span className="text-sm font-black text-emerald-400 mt-1 block">
                                        {formatCurrency(dayDetailData?.summary?.gross_profit || selectedDay.gross_profit)}
                                    </span>
                                </div>
                            </div>

                            {loadingDayDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading day breakdown...</span>
                                </div>
                            ) : (
                                <>
                                    {/* Breakdown 1: Orders Transacted on this Date */}
                                    <div>
                                        <div className="flex items-center justify-between mb-3">
                                            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                                Receipts / Orders ({dayDetailData?.orders?.length || 0})
                                            </h4>
                                            <span className="text-[11px] text-gray-500">Transacted during this period</span>
                                        </div>

                                        <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                    <tr>
                                                        <th className="px-4 py-3 font-semibold">Order #</th>
                                                        <th className="px-4 py-3 font-semibold">Time</th>
                                                        <th className="px-4 py-3 font-semibold">Ticket / Table</th>
                                                        <th className="px-4 py-3 font-semibold">Cashier</th>
                                                        <th className="px-4 py-3 font-semibold">Payment</th>
                                                        <th className="px-4 py-3 font-semibold text-right">Gross</th>
                                                        <th className="px-4 py-3 font-semibold text-right">Net</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-white/5">
                                                    {(!dayDetailData?.orders || dayDetailData.orders.length === 0) ? (
                                                        <tr>
                                                            <td colSpan="7" className="px-4 py-8 text-center text-gray-500">
                                                                No individual orders recorded for this date.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        dayDetailData.orders.map(order => (
                                                            <tr key={order.id} className="hover:bg-white/5 transition-colors">
                                                                <td className="px-4 py-3 font-medium text-white">{order.order_number || `#${order.id}`}</td>
                                                                <td className="px-4 py-3 text-gray-400">
                                                                    {new Date(order.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                                </td>
                                                                <td className="px-4 py-3 text-gray-300">{order.ticket_name || '-'}</td>
                                                                <td className="px-4 py-3 text-gray-300">{order.cashier_name || 'Staff'}</td>
                                                                <td className="px-4 py-3">
                                                                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-gray-300 text-[10px] uppercase font-semibold">
                                                                        {order.payment_method || 'Cash'}
                                                                    </span>
                                                                </td>
                                                                <td className="px-4 py-3 text-right text-gray-300">
                                                                    ₱{Number(order.gross_amount || 0).toFixed(2)}
                                                                </td>
                                                                <td className="px-4 py-3 text-right font-bold text-butterscotch">
                                                                    ₱{Number(order.net_amount || 0).toFixed(2)}
                                                                </td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>

                                    {/* Breakdown 2: Items Sold on this Date */}
                                    <div>
                                        <div className="flex items-center justify-between mb-3">
                                            <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                                Items Sold Breakdown ({dayDetailData?.items?.length || 0})
                                            </h4>
                                            <span className="text-[11px] text-gray-500">Grouped by product</span>
                                        </div>

                                        <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                            <table className="w-full text-left text-xs">
                                                <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                    <tr>
                                                        <th className="px-4 py-3 font-semibold">Product Name</th>
                                                        <th className="px-4 py-3 font-semibold">Category</th>
                                                        <th className="px-4 py-3 font-semibold text-center">Qty Sold</th>
                                                        <th className="px-4 py-3 font-semibold text-right">Unit Price</th>
                                                        <th className="px-4 py-3 font-semibold text-right">Total Amount</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-white/5">
                                                    {(!dayDetailData?.items || dayDetailData.items.length === 0) ? (
                                                        <tr>
                                                            <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                                                                No item breakdown data recorded for this date.
                                                            </td>
                                                        </tr>
                                                    ) : (
                                                        dayDetailData.items.map((item, i) => (
                                                            <tr key={i} className="hover:bg-white/5 transition-colors">
                                                                <td className="px-4 py-3 font-medium text-white">{item.item_name}</td>
                                                                <td className="px-4 py-3 text-gray-400">{item.category_name || 'Uncategorized'}</td>
                                                                <td className="px-4 py-3 text-center text-white font-bold">{item.quantity}</td>
                                                                <td className="px-4 py-3 text-right text-gray-300">₱{Number(item.price || 0).toFixed(2)}</td>
                                                                <td className="px-4 py-3 text-right font-bold text-white">₱{Number(item.total_amount || 0).toFixed(2)}</td>
                                                            </tr>
                                                        ))
                                                    )}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>

                        {/* Footer */}
                        <div className="p-4 border-t border-white/10 flex justify-between items-center bg-[#121316] text-xs text-gray-400">
                            <span>Silingan Gastro POS Daily Detailed Audit</span>
                            <button
                                onClick={() => setSelectedDay(null)}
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
