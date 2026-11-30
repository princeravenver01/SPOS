import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, Calendar, Store, Filter, ChevronUp, ChevronDown, Download, FileText, Eye, X, TrendingUp } from 'lucide-react';
import AdminLayout from './AdminLayout';
import { exportToCSV, printReportPDF } from '../utils/exportUtils';

export default function AdminInventoryValuation() {
    const [searchParams] = useSearchParams();
    const branchId = searchParams.get('branch_id');
    
    const [valuationData, setValuationData] = useState([]);
    const [branches, setBranches] = useState([]);
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [selectedProduct, setSelectedProduct] = useState(null);

    // Filter states
    const [dateFilter, setDateFilter] = useState('');
    const [storeFilter, setStoreFilter] = useState(branchId || 'All stores');
    const [categoryFilter, setCategoryFilter] = useState('All categories');

    // Sorting states
    const [sortColumn, setSortColumn] = useState('name');
    const [sortDirection, setSortDirection] = useState('asc');

    useEffect(() => {
        fetchBranches();
        fetchCategories();
    }, []);

    useEffect(() => {
        if (branches.length > 0) {
            fetchValuation();
        }
    }, [branches, storeFilter, dateFilter]);

    const fetchBranches = async () => {
        try {
            const res = await fetch('/api/branches');
            const data = await res.json();
            setBranches(data);
        } catch (err) {
            console.error('Failed to fetch branches', err);
        }
    };

    const fetchCategories = async () => {
        try {
            const res = await fetch('/api/categories');
            const data = await res.json();
            setCategories(data);
        } catch (err) {
            console.error('Failed to fetch categories', err);
        }
    };

    const fetchValuation = async () => {
        setLoading(true);
        try {
            let url = `/api/inventory-valuation?t=${Date.now()}`;
            if (storeFilter !== 'All stores') {
                url += `&branch_id=${storeFilter}`;
            }
            if (dateFilter) {
                url += `&date=${dateFilter}`;
            }

            const res = await fetch(url);
            const data = await res.json();
            setValuationData(data);
        } catch (err) {
            console.error('Failed to fetch valuation data', err);
        } finally {
            setLoading(false);
        }
    };

    // Derived filtered & sorted data
    const processedData = useMemo(() => {
        let result = [...valuationData];

        // 1. Apply Filters (Store and Date are handled by API, Category is local)
        if (categoryFilter !== 'All categories') {
            result = result.filter(item => item.category_name === categoryFilter);
        }

        // 2. Apply Sorting
        result.sort((a, b) => {
            let valA = a[sortColumn];
            let valB = b[sortColumn];
            
            if (['in_stock', 'cost', 'price', 'inventory_value', 'retail_value', 'potential_profit', 'margin'].includes(sortColumn)) {
                valA = parseFloat(valA) || 0;
                valB = parseFloat(valB) || 0;
            } else {
                valA = (valA || '').toString().toLowerCase();
                valB = (valB || '').toString().toLowerCase();
            }

            if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
            if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
            return 0;
        });

        return result;
    }, [valuationData, categoryFilter, sortColumn, sortDirection]);

    const handleSort = (column) => {
        if (sortColumn === column) {
            setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortColumn(column);
            setSortDirection('desc'); // Default desc for numbers
        }
    };

    const SortIcon = ({ column }) => {
        if (sortColumn !== column) return <ChevronUp className="inline-block opacity-20 ml-1" size={14} />;
        return sortDirection === 'asc' ? <ChevronUp className="inline-block text-butterscotch ml-1" size={14} /> : <ChevronDown className="inline-block text-butterscotch ml-1" size={14} />;
    };

    const formatCurrency = (value) => {
        return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(value || 0);
    };

    const formatPercent = (value) => {
        return `${(value || 0).toFixed(2)}%`;
    };

    // Calculate totals based on filtered processedData
    const totals = useMemo(() => {
        return processedData.reduce((acc, curr) => {
            acc.inventoryValue += curr.inventory_value;
            acc.retailValue += curr.retail_value;
            acc.potentialProfit += curr.potential_profit;
            return acc;
        }, { inventoryValue: 0, retailValue: 0, potentialProfit: 0 });
    }, [processedData]);

    const totalMargin = totals.retailValue > 0 ? (totals.potentialProfit / totals.retailValue) * 100 : 0;

    const handleExportAll = () => {
        const filename = `Inventory_Valuation_${dateFilter || 'Current'}`;
        exportToCSV(filename, [
            { label: 'Product Name', key: 'name' },
            { label: 'Category', key: 'category_name' },
            { label: 'In Stock', key: 'in_stock' },
            { label: 'Unit Cost (PHP)', key: 'cost', format: v => Number(v || 0).toFixed(2) },
            { label: 'Retail Price (PHP)', key: 'price', format: v => Number(v || 0).toFixed(2) },
            { label: 'Inventory Value (PHP)', key: 'inventory_value', format: v => Number(v || 0).toFixed(2) },
            { label: 'Retail Value (PHP)', key: 'retail_value', format: v => Number(v || 0).toFixed(2) },
            { label: 'Potential Profit (PHP)', key: 'potential_profit', format: v => Number(v || 0).toFixed(2) },
            { label: 'Margin (%)', key: 'margin', format: v => `${Number(v || 0).toFixed(2)}%` }
        ], processedData || []);
    };

    const handleExportProductExcel = () => {
        if (!selectedProduct) return;
        const filename = `Valuation_${(selectedProduct.name || 'Product').replace(/[^a-zA-Z0-9_-]/g, '_')}`;
        exportToCSV(filename, [
            { label: 'Metric', key: 'metric' },
            { label: 'Value', key: 'value' }
        ], [
            { metric: 'Product Name', value: selectedProduct.name },
            { metric: 'Category', value: selectedProduct.category_name || 'N/A' },
            { metric: 'Units In Stock', value: selectedProduct.in_stock },
            { metric: 'Unit Cost (PHP)', value: Number(selectedProduct.cost || 0).toFixed(2) },
            { metric: 'Retail Price (PHP)', value: Number(selectedProduct.price || 0).toFixed(2) },
            { metric: 'Total Inventory Cost Value (PHP)', value: Number(selectedProduct.inventory_value || 0).toFixed(2) },
            { metric: 'Total Retail Expected Value (PHP)', value: Number(selectedProduct.retail_value || 0).toFixed(2) },
            { metric: 'Potential Gross Profit (PHP)', value: Number(selectedProduct.potential_profit || 0).toFixed(2) },
            { metric: 'Profit Margin (%)', value: `${Number(selectedProduct.margin || 0).toFixed(2)}%` }
        ]);
    };

    const handlePrintProductPDF = () => {
        if (!selectedProduct) return;
        printReportPDF({
            title: `Asset Valuation: ${selectedProduct.name}`,
            subtitle: `Category: ${selectedProduct.category_name || 'General'} | Stock Balance: ${selectedProduct.in_stock} units`,
            metadata: [
                { label: 'Product', value: selectedProduct.name },
                { label: 'Category', value: selectedProduct.category_name || 'N/A' },
                { label: 'Current In-Stock', value: `${selectedProduct.in_stock} units` },
                { label: 'Unit Acquisition Cost', value: formatCurrency(selectedProduct.cost) },
                { label: 'Target Retail Price', value: formatCurrency(selectedProduct.price) },
                { label: 'Profit Margin', value: formatPercent(selectedProduct.margin) }
            ],
            columns: [
                { label: 'Valuation Aspect', key: 'aspect' },
                { label: 'Calculated Value', key: 'val', align: 'right' }
            ],
            rows: [
                { aspect: 'Inventory Asset Base (Cost)', val: formatCurrency(selectedProduct.inventory_value) },
                { aspect: 'Gross Retail Value at Sale', val: formatCurrency(selectedProduct.retail_value) },
                { aspect: 'Unrealized Gross Profit', val: formatCurrency(selectedProduct.potential_profit) },
                { aspect: 'Expected Gross Margin', val: formatPercent(selectedProduct.margin) }
            ],
            totals: [
                { label: 'Total Capital Invested', value: formatCurrency(selectedProduct.inventory_value), isBold: true },
                { label: 'Total Potential Profit', value: formatCurrency(selectedProduct.potential_profit), isBold: true }
            ]
        });
    };

    return (
        <AdminLayout>
            <div className="flex flex-col h-full animate-fade-in">
                <div className="flex items-end justify-between mb-8">
                    <div>
                        <h2 className="text-3xl font-bold text-white mb-2 flex items-center gap-3">
                            <Calculator className="text-butterscotch" size={32} /> 
                            Inventory Valuation
                        </h2>
                        <p className="text-sm text-gray-400">
                            {dateFilter 
                                ? `The data is calculated at the end of the day for ${dateFilter}` 
                                : `The data is calculated based on current real-time stock`}
                        </p>
                    </div>
                    <button
                        onClick={handleExportAll}
                        className="flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-semibold uppercase tracking-wider transition-colors"
                    >
                        <Download size={15} /> Export CSV
                    </button>
                </div>

                {/* Top Summary Cards */}
                <div className="grid grid-cols-4 gap-4 mb-6">
                    <div className="bg-charcoal-light border border-white/5 p-6 rounded-xl shadow-lg flex flex-col justify-center">
                        <span className="text-sm text-gray-400 font-medium mb-1">Total inventory value</span>
                        <span className="text-3xl font-bold text-white">{formatCurrency(totals.inventoryValue)}</span>
                    </div>
                    <div className="bg-charcoal-light border border-white/5 p-6 rounded-xl shadow-lg flex flex-col justify-center">
                        <span className="text-sm text-gray-400 font-medium mb-1">Total retail value</span>
                        <span className="text-3xl font-bold text-white">{formatCurrency(totals.retailValue)}</span>
                    </div>
                    <div className="bg-charcoal-light border border-white/5 p-6 rounded-xl shadow-lg flex flex-col justify-center">
                        <span className="text-sm text-gray-400 font-medium mb-1">Potential profit</span>
                        <span className="text-3xl font-bold text-white">{formatCurrency(totals.potentialProfit)}</span>
                    </div>
                    <div className="bg-charcoal-light border border-white/5 p-6 rounded-xl shadow-lg flex flex-col justify-center">
                        <span className="text-sm text-gray-400 font-medium mb-1">Margin</span>
                        <span className="text-3xl font-bold text-white">{formatPercent(totalMargin)}</span>
                    </div>
                </div>

                <div className="bg-charcoal-light rounded-xl shadow-lg flex-1 flex flex-col overflow-hidden relative max-w-7xl w-full border border-white/5">
                    {/* Filter Bar */}
                    <div className="border-b border-white/5 p-4 bg-black/20 flex flex-wrap items-center gap-4 text-sm text-gray-300">
                        {/* Custom Date Input */}
                        <div className="flex items-center gap-2 bg-black/40 px-3 h-10 rounded border border-white/10 focus-within:border-butterscotch transition-colors">
                            <Calendar size={16} className="text-gray-400" />
                            <input 
                                type="date" 
                                value={dateFilter}
                                onChange={e => setDateFilter(e.target.value)}
                                className="bg-transparent text-sm text-white focus:outline-none placeholder-gray-500 w-[130px]" 
                                title="Select a historical date"
                            />
                            {dateFilter && (
                                <button onClick={() => setDateFilter('')} className="text-gray-500 hover:text-white ml-2 text-xs">Clear</button>
                            )}
                        </div>
                        
                        <div className="flex items-center bg-black/40 px-3 h-10 rounded border border-white/10 focus-within:border-butterscotch transition-colors relative">
                            <Store size={16} className="text-gray-400 absolute left-3 pointer-events-none" />
                            <select 
                                value={storeFilter}
                                onChange={e => setStoreFilter(e.target.value)}
                                className="bg-transparent pl-7 pr-4 w-full h-full focus:outline-none text-white appearance-none cursor-pointer"
                            >
                                <option className="bg-charcoal" value="All stores">All stores</option>
                                {branches.map(b => <option key={b.id} value={b.id} className="bg-charcoal">{b.name}</option>)}
                            </select>
                            <ChevronDown size={14} className="text-gray-400 absolute right-3 pointer-events-none" />
                        </div>
                        
                        <div className="flex items-center bg-black/40 px-3 h-10 rounded border border-white/10 focus-within:border-butterscotch transition-colors relative">
                            <Filter size={16} className="text-gray-400 absolute left-3 pointer-events-none" />
                            <select 
                                value={categoryFilter}
                                onChange={e => setCategoryFilter(e.target.value)}
                                className="bg-transparent pl-7 pr-4 w-full h-full focus:outline-none text-white appearance-none cursor-pointer"
                            >
                                <option className="bg-charcoal" value="All categories">All categories</option>
                                {categories.map(c => <option key={c.id} value={c.name} className="bg-charcoal">{c.name}</option>)}
                            </select>
                            <ChevronDown size={14} className="text-gray-400 absolute right-3 pointer-events-none" />
                        </div>
                    </div>

                    <div className="flex-1 overflow-auto p-4">
                        <table className="w-full text-left text-sm text-gray-300">
                            <thead>
                                <tr className="border-b-2 border-white/10 bg-black/40 select-none">
                                    <th onClick={() => handleSort('name')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs cursor-pointer hover:text-white transition-colors group">
                                        Item <SortIcon column="name" />
                                    </th>
                                    <th onClick={() => handleSort('in_stock')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        In stock <SortIcon column="in_stock" />
                                    </th>
                                    <th onClick={() => handleSort('cost')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        Cost <SortIcon column="cost" />
                                    </th>
                                    <th onClick={() => handleSort('inventory_value')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        Inventory value <SortIcon column="inventory_value" />
                                    </th>
                                    <th onClick={() => handleSort('retail_value')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        Retail value <SortIcon column="retail_value" />
                                    </th>
                                    <th onClick={() => handleSort('potential_profit')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        Potential profit <SortIcon column="potential_profit" />
                                    </th>
                                    <th onClick={() => handleSort('margin')} className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-right cursor-pointer hover:text-white transition-colors group">
                                        Margin <SortIcon column="margin" />
                                    </th>
                                    <th className="px-4 py-3 font-bold text-gray-400 uppercase tracking-wider text-xs text-center w-20">
                                        Action
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr>
                                        <td colSpan="8" className="py-12 text-center text-gray-400">Calculating valuation...</td>
                                    </tr>
                                ) : processedData.length === 0 ? (
                                    <tr>
                                        <td colSpan="8" className="py-16 text-center">
                                            <Calculator size={48} className="mx-auto text-gray-600 mb-4 opacity-50" />
                                            <p className="text-gray-400 text-lg">No tracked items found matching filters.</p>
                                        </td>
                                    </tr>
                                ) : (
                                    processedData.map(item => (
                                        <tr 
                                            key={item.id} 
                                            onClick={() => setSelectedProduct(item)}
                                            className="border-b border-white/5 hover:bg-white/10 cursor-pointer transition-colors group"
                                        >
                                            <td className="px-4 py-4 font-bold text-white group-hover:text-butterscotch transition-colors">{item.name}</td>
                                            <td className="px-4 py-4 text-right text-gray-300">
                                                {parseFloat(item.in_stock)}
                                            </td>
                                            <td className="px-4 py-4 text-right text-gray-300">
                                                {formatCurrency(item.cost)}
                                            </td>
                                            <td className="px-4 py-4 text-right font-bold text-white">
                                                {formatCurrency(item.inventory_value)}
                                            </td>
                                            <td className="px-4 py-4 text-right font-bold text-white">
                                                {formatCurrency(item.retail_value)}
                                            </td>
                                            <td className="px-4 py-4 text-right text-gray-300">
                                                {formatCurrency(item.potential_profit)}
                                            </td>
                                            <td className="px-4 py-4 text-right text-gray-300">
                                                {formatPercent(item.margin)}
                                            </td>
                                            <td className="px-4 py-4 text-center">
                                                <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-butterscotch/10 text-butterscotch text-xs font-medium group-hover:bg-butterscotch group-hover:text-black transition-colors">
                                                    <Eye size={12} /> View
                                                </span>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>

                {/* Product Valuation Detail Modal */}
                {selectedProduct && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
                        <div className="bg-[#18191c] border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                            {/* Modal Header */}
                            <div className="p-6 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                                <div className="flex items-center gap-3">
                                    <div className="p-3 bg-butterscotch/10 text-butterscotch rounded-xl">
                                        <TrendingUp size={24} />
                                    </div>
                                    <div>
                                        <h3 className="text-xl font-bold text-white">{selectedProduct.name}</h3>
                                        <p className="text-xs text-gray-400 mt-0.5">Category: {selectedProduct.category_name || 'General'} • In Stock: {selectedProduct.in_stock} units</p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2">
                                    <button 
                                        onClick={handleExportProductExcel}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#107c41]/20 hover:bg-[#107c41]/30 border border-[#107c41]/40 text-[#2dd4bf] rounded-lg text-xs font-medium transition-colors"
                                        title="Export Excel"
                                    >
                                        <Download size={14} /> Excel
                                    </button>
                                    <button 
                                        onClick={handlePrintProductPDF}
                                        className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 rounded-lg text-xs font-medium transition-colors"
                                        title="Download PDF"
                                    >
                                        <FileText size={14} /> PDF
                                    </button>
                                    <button 
                                        onClick={() => setSelectedProduct(null)}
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
                                        <div className="text-xs text-gray-400">Unit Cost</div>
                                        <div className="text-lg font-bold text-white mt-1">
                                            {formatCurrency(selectedProduct.cost)}
                                        </div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Retail Selling Price</div>
                                        <div className="text-lg font-bold text-butterscotch mt-1">
                                            {formatCurrency(selectedProduct.price)}
                                        </div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Inventory Cost Value</div>
                                        <div className="text-lg font-bold text-white mt-1">
                                            {formatCurrency(selectedProduct.inventory_value)}
                                        </div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Total Retail Value</div>
                                        <div className="text-lg font-bold text-white mt-1">
                                            {formatCurrency(selectedProduct.retail_value)}
                                        </div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Potential Gross Profit</div>
                                        <div className="text-xl font-bold text-emerald-400 mt-1">
                                            {formatCurrency(selectedProduct.potential_profit)}
                                        </div>
                                    </div>
                                    <div className="bg-white/5 border border-white/5 rounded-xl p-4">
                                        <div className="text-xs text-gray-400">Gross Margin</div>
                                        <div className="text-xl font-bold text-butterscotch mt-1">
                                            {formatPercent(selectedProduct.margin)}
                                        </div>
                                    </div>
                                </div>

                                <div className="bg-black/30 rounded-xl p-5 border border-white/5 space-y-3">
                                    <h4 className="text-xs font-semibold uppercase tracking-wider text-gray-400">Stock & Asset Breakdown</h4>
                                    <div className="flex justify-between py-1.5 border-b border-white/5 text-sm">
                                        <span className="text-gray-400">Current Stock Quantity:</span>
                                        <span className="text-white font-medium">{selectedProduct.in_stock} units</span>
                                    </div>
                                    <div className="flex justify-between py-1.5 border-b border-white/5 text-sm">
                                        <span className="text-gray-400">Estimated Turnover Profit / Unit:</span>
                                        <span className="text-emerald-400 font-medium">{formatCurrency((selectedProduct.price || 0) - (selectedProduct.cost || 0))}</span>
                                    </div>
                                </div>
                            </div>

                            {/* Modal Footer */}
                            <div className="p-4 border-t border-white/10 flex justify-end gap-3 bg-white/[0.02]">
                                <button
                                    onClick={() => setSelectedProduct(null)}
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
