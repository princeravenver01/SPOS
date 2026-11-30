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
    TrendingUp,
    FileText,
    Eye,
    X
} from 'lucide-react';
import { 
    BarChart, 
    Bar, 
    XAxis, 
    YAxis, 
    CartesianGrid, 
    Tooltip, 
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell,
    Legend
} from 'recharts';
import AdminLayout from '../AdminLayout';
import { exportToCSV, printReportPDF } from '../../utils/exportUtils';
import ColumnVisibilityDropdown from './ColumnVisibilityDropdown';
import ReportBranchFilter from './ReportBranchFilter';
import { appendReportParams, toManilaDateInput } from '../../utils/reportFilters';

const PIE_COLORS = ['#FBBD05', '#34A853', '#4285F4', '#EA4335', '#9C27B0'];

export default function AdminSalesByItem() {
    const [salesData, setSalesData] = useState({
        tableData: [],
        top5Items: [],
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
        { key: 'item_name', label: 'Item', visible: true, disabled: true },
        { key: 'category_name', label: 'Category', visible: true },
        { key: 'items_sold', label: 'Items sold', visible: true },
        { key: 'gross_sales', label: 'Gross sales', visible: true },
        { key: 'refunds', label: 'Refunds', visible: true },
        { key: 'discounts', label: 'Discounts', visible: true },
        { key: 'net_sales', label: 'Net sales', visible: true },
        { key: 'cogs', label: 'Cost of goods', visible: true },
        { key: 'gross_profit', label: 'Gross profit', visible: true },
        { key: 'margin', label: 'Margin', visible: true }
    ];
    const [columns, setColumns] = useState(() => {
        try {
            const saved = localStorage.getItem('spos_cols_sales_by_item');
            return saved ? JSON.parse(saved) : defaultColumns;
        } catch {
            return defaultColumns;
        }
    });

    const handleColumnsChange = (updated) => {
        setColumns(updated);
        try {
            localStorage.setItem('spos_cols_sales_by_item', JSON.stringify(updated));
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
            format: (val, row) => {
                if (c.key === 'margin') return `${Number(val || 0).toFixed(2)}%`;
                if (c.key === 'category_name') return val || 'Uncategorized';
                if (c.key === 'items_sold') return Number(val || 0);
                if (['gross_sales', 'refunds', 'discounts', 'net_sales', 'cogs', 'gross_profit'].includes(c.key)) {
                    return Number(val || 0).toFixed(2);
                }
                return val;
            }
        }));

        const filename = `Sales_By_Item_${startDate}_to_${endDate}`;
        exportToCSV(filename, visibleCols, salesData.tableData || []);
    };

    const [selectedItem, setSelectedItem] = useState(null);
    const [itemDetailData, setItemDetailData] = useState(null);
    const [loadingItemDetail, setLoadingItemDetail] = useState(false);

    const handleRowClick = async (item) => {
        setSelectedItem(item);
        setLoadingItemDetail(true);
        try {
            // Load detail breakdown for this item
            const queryParams = new URLSearchParams({
                startDate,
                endDate,
                itemName: item.item_name || '',
                productId: item.product_id || ''
            });
            if (employeeId !== 'all') queryParams.append('employeeId', employeeId);
            if (branchId !== 'all') queryParams.append('branchId', branchId);

            const res = await fetch(`/api/reports/sales-by-item/detail?${queryParams.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setItemDetailData(data);
            } else {
                setItemDetailData({ item, transactions: [] });
            }
        } catch (e) {
            console.error('Error fetching item detail', e);
            setItemDetailData({ item, transactions: [] });
        } finally {
            setLoadingItemDetail(false);
        }
    };

    const handleExportItemExcel = () => {
        if (!selectedItem) return;
        const filename = `Item_Detail_${(selectedItem.item_name || 'Item').replace(/[^a-zA-Z0-9_-]/g, '_')}_${startDate}_to_${endDate}`;
        const txs = itemDetailData?.transactions || [];
        
        if (txs.length > 0) {
            exportToCSV(filename, [
                { label: 'Receipt / Order #', key: 'order_id', format: (val, row) => row.order_number || `#${row.order_id || val}` },
                { label: 'Date & Time', key: 'created_at', format: (val) => val ? new Date(val).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (val) => val || '-' },
                { label: 'Cashier / Staff', key: 'cashier_name', format: (val) => val || 'Staff' },
                { label: 'Qty Sold', key: 'quantity', format: (val) => Number(val || 0) },
                { label: 'Price (PHP)', key: 'price', format: (val) => Number(val || 0).toFixed(2) },
                { label: 'Total Amount (PHP)', key: 'total_amount', format: (val) => Number(val || 0).toFixed(2) }
            ], txs);
        } else {
            // Export single summary row
            exportToCSV(filename, [
                { label: 'Item Name', key: 'item_name' },
                { label: 'Category', key: 'category_name' },
                { label: 'Items Sold', key: 'items_sold' },
                { label: 'Gross Sales', key: 'gross_sales' },
                { label: 'Refunds', key: 'refunds' },
                { label: 'Discounts', key: 'discounts' },
                { label: 'Net Sales', key: 'net_sales' },
                { label: 'COGS', key: 'cogs' },
                { label: 'Gross Profit', key: 'gross_profit' },
                { label: 'Margin %', key: 'margin', format: v => `${Number(v || 0).toFixed(2)}%` }
            ], [selectedItem]);
        }
    };

    const handlePrintItemPDF = () => {
        if (!selectedItem) return;
        const txs = itemDetailData?.transactions || [];
        printReportPDF({
            title: `Item Sales Detail: ${selectedItem.item_name}`,
            subtitle: `Silingan Gastro POS - Performance Analysis (${startDate} to ${endDate})`,
            metadata: [
                { label: 'Item Name', value: selectedItem.item_name },
                { label: 'Category', value: selectedItem.category_name || 'Uncategorized' },
                { label: 'Date Range', value: `${startDate} to ${endDate}` },
                { label: 'Total Units Sold', value: String(selectedItem.items_sold) },
                { label: 'Net Sales', value: formatCurrency(selectedItem.net_sales) },
                { label: 'Gross Profit', value: formatCurrency(selectedItem.gross_profit) }
            ],
            columns: [
                { label: 'Order / Receipt', key: 'order_id', format: (v, r) => r.order_number || `#${r.order_id || v}` },
                { label: 'Date & Time', key: 'created_at', format: (v) => v ? new Date(v).toLocaleString() : '-' },
                { label: 'Ticket / Table', key: 'ticket_name', format: (v) => v || '-' },
                { label: 'Cashier', key: 'cashier_name', format: (v) => v || 'Staff' },
                { label: 'Qty', key: 'quantity', align: 'center' },
                { label: 'Unit Price', key: 'price', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` },
                { label: 'Total', key: 'total_amount', align: 'right', format: (v) => `₱${Number(v || 0).toFixed(2)}` }
            ],
            rows: txs,
            totals: [
                { label: 'Items Sold', value: String(selectedItem.items_sold) },
                { label: 'Gross Sales', value: formatCurrency(selectedItem.gross_sales) },
                { label: 'Net Sales', value: formatCurrency(selectedItem.net_sales) },
                { label: 'COGS', value: formatCurrency(selectedItem.cogs) },
                { label: 'Gross Profit', value: formatCurrency(selectedItem.gross_profit), isBold: true }
            ]
        });
    };

    useEffect(() => {
        fetchEmployees();
    }, []);

    useEffect(() => {
        fetchSalesByItem();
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

    const fetchSalesByItem = async () => {
        setLoading(true);
        try {
            const response = await fetch(appendReportParams('/api/reports/sales-by-item', { startDate, endDate, employeeId, branchId }));
            if (response.ok) {
                const data = await response.json();
                if (data.success) {
                    setHasData(data.tableData && data.tableData.length > 0);

                    // Generate all dates in range for the Bar Chart
                    const start = new Date(startDate);
                    const end = new Date(endDate);
                    const allDates = [];
                    
                    for (let dt = new Date(start); dt <= end; dt.setDate(dt.getDate() + 1)) {
                        allDates.push({
                            date: toManilaDateInput(dt),
                            net_sales: 0
                        });
                    }

                    // Merge with actual chart data
                    const mergedChartData = allDates.map(day => {
                        const actualData = data.chartData.find(d => d.date === day.date);
                        return actualData ? { ...day, ...actualData } : day;
                    });

                    const num = (v) => Number(v) || 0;
                    const normalizedChart = mergedChartData.map(d => ({ ...d, net_sales: num(d.net_sales) }));
                    const normalizedTop5 = (data.top5Items || []).map(i => ({
                        ...i,
                        net_sales: num(i.net_sales),
                        items_sold: num(i.items_sold)
                    }));

                    setSalesData({
                        tableData: data.tableData,
                        top5Items: normalizedTop5,
                        chartData: normalizedChart
                    });
                }
            }
        } catch (error) {
            console.error("Failed to fetch sales by item", error);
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
            const d = new Date(day.date + 'T00:00:00');
            let key;
            let displayDate;

            if (timeGrouping === 'Months') {
                key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
                displayDate = d.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
            } else if (timeGrouping === 'Weeks') {
                const dayOfWeek = d.getDay();
                const diff = d.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1);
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
                    net_sales: 0
                };
            }

            grouped[key].net_sales += Number(day.net_sales);
        });

        return Object.values(grouped);
    };

    const displayChartData = getGroupedData();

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

                {/* Charts Area */}
                <div className="flex gap-6 h-[400px]">
                    {/* Top 5 Items */}
                    <div className="glass-panel p-6 rounded-xl w-1/3 flex flex-col relative overflow-hidden">
                        <div className="flex justify-between items-center mb-6 z-10">
                            <h3 className="text-lg font-semibold text-white">Top 5 items</h3>
                            <span className="text-xs text-gray-400">Net sales</span>
                        </div>
                        <div className="flex-1 w-full relative z-10">
                            {loading ? (
                                <div className="absolute inset-0 flex items-center justify-center">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                                </div>
                            ) : !hasData || salesData.top5Items.length === 0 ? (
                                <div className="absolute inset-0 flex flex-col items-center justify-center text-gray-500">
                                    <div className="w-16 h-16 bg-white/5 rounded-full flex items-center justify-center mb-4">
                                        <TrendingUp size={32} className="text-gray-400" />
                                    </div>
                                    <p className="text-sm font-medium text-gray-400">No data to display</p>
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <PieChart>
                                        <Pie
                                            data={salesData.top5Items}
                                            dataKey="net_sales"
                                            nameKey="item_name"
                                            cx="50%"
                                            cy="50%"
                                            innerRadius={60}
                                            outerRadius={90}
                                            paddingAngle={5}
                                        >
                                            {salesData.top5Items.map((entry, index) => (
                                                <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                                            ))}
                                        </Pie>
                                        <Tooltip 
                                            contentStyle={{ backgroundColor: '#1f2937', borderColor: '#374151', borderRadius: '0.5rem', color: '#fff' }}
                                            formatter={(value) => formatCurrency(value)}
                                        />
                                        <Legend 
                                            verticalAlign="bottom" 
                                            height={36} 
                                            iconType="circle"
                                            formatter={(value) => <span className="text-gray-300 text-xs">{value}</span>}
                                        />
                                    </PieChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Sales by Item Chart */}
                    <div className="glass-panel p-6 rounded-xl w-2/3 flex flex-col relative overflow-hidden">
                        <div className="flex justify-between items-center mb-6 z-10">
                            <h3 className="text-lg font-semibold text-white">Sales by item chart</h3>
                            <div className="flex gap-4">
                                <select className="bg-charcoal border border-charcoal-light rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none cursor-pointer">
                                    <option value="Bar">Bar</option>
                                </select>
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
                        
                        <div className="flex-1 w-full relative z-10">
                            {loading ? (
                                <div className="absolute inset-0 flex items-center justify-center">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch"></div>
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={displayChartData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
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
                                            cursor={{fill: 'rgba(255,255,255,0.05)'}}
                                            formatter={(value) => [formatCurrency(value), 'Net Sales']}
                                            labelFormatter={(label) => timeGrouping === 'Days' ? formatDate(label) : label}
                                        />
                                        <Bar 
                                            dataKey="net_sales" 
                                            fill="#FBBD05" 
                                            radius={[4, 4, 0, 0]} 
                                            maxBarSize={40}
                                        />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                        {/* Decorative background gradient */}
                        <div className="absolute top-0 right-0 w-96 h-96 bg-butterscotch/5 rounded-full blur-3xl -z-0 pointer-events-none transform translate-x-1/2 -translate-y-1/2"></div>
                    </div>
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
                        <table className="w-full text-left text-sm text-gray-400 whitespace-nowrap">
                            <thead className="text-xs uppercase bg-black/20 text-gray-500 border-b border-white/5">
                                <tr>
                                    {isColVisible('item_name') && <th className="px-6 py-4 font-semibold">Item</th>}
                                    {isColVisible('category_name') && <th className="px-6 py-4 font-semibold">Category</th>}
                                    {isColVisible('items_sold') && <th className="px-6 py-4 font-semibold text-right">Items sold</th>}
                                    {isColVisible('gross_sales') && <th className="px-6 py-4 font-semibold text-right">Gross sales</th>}
                                    {isColVisible('refunds') && <th className="px-6 py-4 font-semibold text-right">Refunds</th>}
                                    {isColVisible('discounts') && <th className="px-6 py-4 font-semibold text-right">Discounts</th>}
                                    {isColVisible('net_sales') && <th className="px-6 py-4 font-semibold text-right">Net sales</th>}
                                    {isColVisible('cogs') && <th className="px-6 py-4 font-semibold text-right">Cost of goods</th>}
                                    {isColVisible('gross_profit') && <th className="px-6 py-4 font-semibold text-right">Gross profit</th>}
                                    {isColVisible('margin') && <th className="px-6 py-4 font-semibold text-right">Margin</th>}
                                </tr>
                            </thead>
                            <tbody>
                                {!hasData ? (
                                    <tr>
                                        <td colSpan={columns.filter(c => c.visible).length || 10} className="px-6 py-16 text-center">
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
                                    salesData.tableData.map((row, idx) => (
                                        <tr 
                                            key={idx} 
                                            onClick={() => handleRowClick(row)}
                                            className="border-b border-white/5 hover:bg-butterscotch/10 transition-colors cursor-pointer group"
                                            title="Click to view item transaction detail, download PDF or Excel"
                                        >
                                            {isColVisible('item_name') && (
                                                <td className="px-6 py-4 font-medium text-white flex items-center gap-2">
                                                    <span>{row.item_name}</span>
                                                    <Eye size={13} className="text-gray-500 group-hover:text-butterscotch transition-colors shrink-0" />
                                                </td>
                                            )}
                                            {isColVisible('category_name') && <td className="px-6 py-4 text-white">{row.category_name || 'Uncategorized'}</td>}
                                            {isColVisible('items_sold') && <td className="px-6 py-4 text-right text-white font-bold">{row.items_sold}</td>}
                                            {isColVisible('gross_sales') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_sales)}</td>}
                                            {isColVisible('refunds') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.refunds)}</td>}
                                            {isColVisible('discounts') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.discounts)}</td>}
                                            {isColVisible('net_sales') && <td className="px-6 py-4 text-right text-white font-semibold">{formatCurrency(row.net_sales)}</td>}
                                            {isColVisible('cogs') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.cogs)}</td>}
                                            {isColVisible('gross_profit') && <td className="px-6 py-4 text-right text-white">{formatCurrency(row.gross_profit)}</td>}
                                            {isColVisible('margin') && <td className="px-6 py-4 text-right text-white">{row.margin.toFixed(2)}%</td>}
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

            {/* Item Sales Detail Modal */}
            {selectedItem && createPortal(
                <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-[9999] flex items-center justify-center p-4">
                    <div className="bg-[#18191c] w-full max-w-5xl max-h-[90vh] rounded-3xl flex flex-col overflow-hidden border border-white/20 shadow-[0_25px_70px_rgba(0,0,0,0.95)] animate-fade-in-up">
                        {/* Modal Header */}
                        <div className="p-6 border-b border-white/10 flex justify-between items-center bg-white/5">
                            <div className="flex items-center gap-3">
                                <div className="p-2.5 rounded-xl bg-butterscotch/10 text-butterscotch border border-butterscotch/20">
                                    <FileText size={20} />
                                </div>
                                <div>
                                    <h3 className="text-xl font-bold text-white flex items-center gap-2">
                                        <span>{selectedItem.item_name}</span>
                                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-white/10 text-gray-300 font-normal">
                                            {selectedItem.category_name || 'Uncategorized'}
                                        </span>
                                    </h3>
                                    <p className="text-xs text-gray-400 mt-0.5">
                                        Sales performance and order transactions from {startDate} to {endDate}
                                    </p>
                                </div>
                            </div>

                            <div className="flex items-center gap-2">
                                <button
                                    onClick={handlePrintItemPDF}
                                    className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-butterscotch hover:text-charcoal text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-white/10 shadow-sm"
                                    title="Download or print formatted PDF breakdown"
                                >
                                    <Download size={14} /> Download PDF
                                </button>
                                <button
                                    onClick={handleExportItemExcel}
                                    className="px-3.5 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-500 hover:text-white text-emerald-400 text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border border-emerald-500/30 shadow-sm"
                                    title="Download detailed Excel/CSV spreadsheet"
                                >
                                    <Download size={14} /> Export Excel
                                </button>
                                <button
                                    onClick={() => setSelectedItem(null)}
                                    className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
                                >
                                    <X size={18} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-6 flex-1">
                            {/* Summary Metrics */}
                            <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Units Sold</span>
                                    <span className="text-base font-black text-white mt-1 block">{selectedItem.items_sold}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Sales</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedItem.gross_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Discounts</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedItem.discounts)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Net Sales</span>
                                    <span className="text-base font-black text-butterscotch mt-1 block">{formatCurrency(selectedItem.net_sales)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Cost (COGS)</span>
                                    <span className="text-base font-black text-white mt-1 block">{formatCurrency(selectedItem.cogs)}</span>
                                </div>
                                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/5">
                                    <span className="text-[10px] text-gray-400 uppercase font-semibold block">Gross Profit</span>
                                    <span className="text-base font-black text-emerald-400 mt-1 block">{formatCurrency(selectedItem.gross_profit)}</span>
                                </div>
                            </div>

                            {loadingItemDetail ? (
                                <div className="py-20 flex flex-col items-center justify-center text-gray-400">
                                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-butterscotch mb-3"></div>
                                    <span className="text-xs">Loading item transaction history...</span>
                                </div>
                            ) : (
                                <div>
                                    <div className="flex items-center justify-between mb-3">
                                        <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                                            Order Transactions ({itemDetailData?.transactions?.length || 0})
                                        </h4>
                                        <span className="text-[11px] text-gray-500">Every receipt containing this item</span>
                                    </div>

                                    <div className="border border-white/10 rounded-2xl overflow-hidden bg-black/20">
                                        <table className="w-full text-left text-xs">
                                            <thead className="bg-black/40 text-gray-400 uppercase text-[10px] border-b border-white/10">
                                                <tr>
                                                    <th className="px-4 py-3 font-semibold">Order / Receipt</th>
                                                    <th className="px-4 py-3 font-semibold">Date & Time</th>
                                                    <th className="px-4 py-3 font-semibold">Ticket / Table</th>
                                                    <th className="px-4 py-3 font-semibold">Cashier</th>
                                                    <th className="px-4 py-3 font-semibold text-center">Qty</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Unit Price</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Discount</th>
                                                    <th className="px-4 py-3 font-semibold text-right">Net Total</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-white/5">
                                                {(!itemDetailData?.transactions || itemDetailData.transactions.length === 0) ? (
                                                    <tr>
                                                        <td colSpan="8" className="px-4 py-8 text-center text-gray-500">
                                                            No individual transaction records available for this item in this date range.
                                                        </td>
                                                    </tr>
                                                ) : (
                                                    itemDetailData.transactions.map((tx, i) => (
                                                        <tr key={i} className="hover:bg-white/5 transition-colors">
                                                            <td className="px-4 py-3 font-medium text-white">{tx.order_number || `#${tx.order_id || tx.id}`}</td>
                                                            <td className="px-4 py-3 text-gray-400">
                                                                {new Date(tx.created_at).toLocaleString()}
                                                            </td>
                                                            <td className="px-4 py-3 text-gray-300">{tx.ticket_name || '-'}</td>
                                                            <td className="px-4 py-3 text-gray-300">{tx.cashier_name || 'Staff'}</td>
                                                            <td className="px-4 py-3 text-center text-white font-bold">{tx.quantity}</td>
                                                            <td className="px-4 py-3 text-right text-gray-300">₱{Number(tx.price || 0).toFixed(2)}</td>
                                                            <td className="px-4 py-3 text-right text-amber-400/90 font-medium">
                                                                {Number(tx.discount_amount || 0) > 0 ? `-₱${Number(tx.discount_amount).toFixed(2)}` : '₱0.00'}
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-bold text-butterscotch">
                                                                ₱{Number(tx.total_amount || (tx.quantity * tx.price) || 0).toFixed(2)}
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
                            <span>Silingan Gastro POS Item Performance Detail</span>
                            <button
                                onClick={() => setSelectedItem(null)}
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
