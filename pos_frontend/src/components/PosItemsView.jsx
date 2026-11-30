import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
    Menu, 
    Search, 
    Plus, 
    List, 
    Copy, 
    FileText, 
    Tag, 
    X, 
    Trash2, 
    Edit2, 
    Check, 
    ChevronDown, 
    Sliders,
    ArrowLeft,
    Upload,
    ShieldAlert,
    Lock,
    KeyRound,
    UserCheck,
    CheckCircle2,
    AlertCircle
} from 'lucide-react';

const LABEL_COLORS = ['#fbbd05', '#ef4444', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899', '#f97316'];

const generateEAN13 = () => {
    let code = '200' + Math.floor(Math.random() * 1000000000).toString().padStart(9, '0');
    let sum = 0;
    for (let i = 0; i < 12; i++) {
        sum += parseInt(code[i]) * (i % 2 === 0 ? 1 : 3);
    }
    const checkDigit = (10 - (sum % 10)) % 10;
    return code + checkDigit;
};

export default function PosItemsView({ cashier, onBack, onMenuClick }) {
    const branchId = cashier?.activeBranch?.id || null;

    // Sub-tab selection: 'items' | 'categories' | 'modifiers' | 'discounts'
    const [activeSubTab, setActiveSubTab] = useState('items');

    // Data lists
    const [products, setProducts] = useState([]);
    const [categories, setCategories] = useState([]);
    const [modifiers, setModifiers] = useState([]);
    const [discounts, setDiscounts] = useState([]);
    const [loading, setLoading] = useState(false);

    // Filter & Search states
    const [searchTerm, setSearchTerm] = useState('');
    const [selectedCategoryFilter, setSelectedCategoryFilter] = useState('all');
    const [isFilterDropdownOpen, setIsFilterDropdownOpen] = useState(false);
    const [isSearchActive, setIsSearchActive] = useState(false);

    // Modal forms state
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [editingItem, setEditingItem] = useState(null);

    // Full Comprehensive Product Form State (matching AdminProducts)
    const initialProductState = {
        name: '',
        category_id: '',
        description: '',
        available: true,
        soldBy: 'each',
        price: '',
        cost: '',
        sku: '',
        barcode: '',
        isComposite: false,
        useProduction: false,
        components: [],
        trackStock: false,
        inStock: '',
        lowStock: '',
        hasVariants: false,
        variantOptions: [],
        generatedVariants: [],
        modifiers: [],
        labelColor: '#fbbd05',
        image: null
    };

    const [productForm, setProductForm] = useState(initialProductState);
    const [componentSearch, setComponentSearch] = useState('');
    const [filteredComponents, setFilteredComponents] = useState([]);
    const imageInputRef = useRef(null);

    const [categoryForm, setCategoryForm] = useState({
        name: '',
        color: '#fbbd05'
    });

    const [modifierForm, setModifierForm] = useState({
        name: '',
        is_required: false,
        max_selections: 1,
        options: [{ id: Date.now(), name: '', price: '' }]
    });

    const [discountForm, setDiscountForm] = useState({
        name: '',
        type: 'percentage',
        value: '',
        restricted: false
    });

    // Administrator PIN Authorization State
    const [isAdminAuthModalOpen, setIsAdminAuthModalOpen] = useState(false);
    const [adminUsersList, setAdminUsersList] = useState([]);
    const [selectedAdminUsername, setSelectedAdminUsername] = useState('');
    const [adminPinInput, setAdminPinInput] = useState('');
    const [adminAuthError, setAdminAuthError] = useState('');
    const [pendingAction, setPendingAction] = useState(null); // callback to run upon authorization

    // Fetch data for the active branch
    const fetchAllData = async () => {
        if (!branchId) return;
        setLoading(true);
        try {
            const [prodRes, catRes, modRes, discRes] = await Promise.all([
                fetch(`/api/products?branch_id=${branchId}`),
                fetch(`/api/categories?branch_id=${branchId}`),
                fetch(`/api/modifiers?branch_id=${branchId}`),
                fetch(`/api/discounts?branch_id=${branchId}`)
            ]);

            if (prodRes.ok) {
                const data = await prodRes.json();
                setProducts(Array.isArray(data) ? data : []);
            }
            if (catRes.ok) {
                const data = await catRes.json();
                setCategories(Array.isArray(data) ? data : []);
            }
            if (modRes.ok) {
                const data = await modRes.json();
                setModifiers(Array.isArray(data) ? data : []);
            }
            if (discRes.ok) {
                const data = await discRes.json();
                setDiscounts(Array.isArray(data) ? data : []);
            }
        } catch (err) {
            console.error('Failed to load items data:', err);
        } finally {
            setLoading(false);
        }
    };

    // Fetch administrator users
    const fetchAdminUsers = async () => {
        try {
            const res = await fetch('/api/auth/admin-users');
            if (res.ok) {
                const data = await res.json();
                setAdminUsersList(data);
                if (data.length > 0 && !selectedAdminUsername) {
                    setSelectedAdminUsername(data[0].username);
                }
            }
        } catch (err) {
            console.error('Failed to load admin users:', err);
        }
    };

    useEffect(() => {
        fetchAllData();
        fetchAdminUsers();
    }, [branchId]);

    // Handle variant generation logic
    useEffect(() => {
        if (!productForm.hasVariants) {
            return;
        }

        if (productForm.variantOptions.length === 0) {
            return;
        }

        const validOptions = productForm.variantOptions.filter(o => o.name && o.values);
        if (validOptions.length === 0) return;

        const arrays = validOptions.map(o => o.values.split(',').map(v => v.trim()).filter(v => v));
        if (arrays.some(a => a.length === 0)) return;

        const combine = (arrs) => arrs.reduce((a, b) => a.flatMap(d => b.map(e => [d, e].flat())));
        const combinations = combine(arrays);

        const generated = (Array.isArray(combinations[0]) ? combinations : combinations.map(c => [c])).map((comb, idx) => {
            const variantName = comb.join(' / ');
            const existing = (productForm.generatedVariants || []).find(v => v.name === variantName);
            if (existing) return existing;
            return {
                id: `var-${idx}-${Date.now()}`,
                name: variantName,
                sku: `${productForm.sku || 'SKU'}-${comb.map(c => c.substring(0, 3).toUpperCase()).join('')}`,
                price: productForm.price || 0,
                stock: 0
            };
        });

        setProductForm(prev => ({ ...prev, generatedVariants: generated }));
    }, [productForm.variantOptions, productForm.hasVariants, productForm.sku, productForm.price]);

    // Composite item search
    useEffect(() => {
        if (!componentSearch.trim()) {
            setFilteredComponents([]);
        } else {
            const q = componentSearch.toLowerCase();
            const existingIds = (productForm.components || []).map(c => c.id);
            setFilteredComponents(
                products.filter(p => p.id !== editingItem?.id && !existingIds.includes(p.id) && p.name.toLowerCase().includes(q))
            );
        }
    }, [componentSearch, products, editingItem, productForm.components]);

    // Open Add Modals
    const openAddModal = () => {
        setEditingItem(null);
        if (activeSubTab === 'items') {
            setProductForm({
                ...initialProductState,
                category_id: categories[0]?.id || '',
                barcode: generateEAN13()
            });
        } else if (activeSubTab === 'categories') {
            setCategoryForm({ name: '', color: '#fbbd05' });
        } else if (activeSubTab === 'modifiers') {
            setModifierForm({
                name: '',
                is_required: false,
                max_selections: 1,
                options: [{ id: Date.now(), name: '', price: '' }]
            });
        } else if (activeSubTab === 'discounts') {
            setDiscountForm({
                name: '',
                type: 'percentage',
                value: '',
                restricted: false
            });
        }
        setIsAddModalOpen(true);
    };

    // Open Edit Modals
    const openEditModal = (item) => {
        setEditingItem(item);
        if (activeSubTab === 'items') {
            const existingModIds = Array.isArray(item.modifiers) 
                ? item.modifiers.map(m => (typeof m === 'object' ? m.id : m)) 
                : (item.modifier_ids || []);

            setProductForm({
                name: item.name || '',
                category_id: item.category_id || '',
                description: item.description || '',
                available: item.is_available !== false && item.available !== false,
                soldBy: item.sold_by || 'each',
                price: item.price || '',
                cost: item.cost || '',
                sku: item.sku || '',
                barcode: item.barcode || generateEAN13(),
                isComposite: !!item.is_composite,
                useProduction: !!item.use_production,
                components: item.components || [],
                trackStock: !!item.track_stock,
                inStock: item.in_stock ?? '',
                lowStock: item.low_stock ?? '',
                hasVariants: !!(item.hasVariants || (item.variants && item.variants.length > 0) || (item.generatedVariants && item.generatedVariants.length > 0)),
                variantOptions: [],
                generatedVariants: item.generatedVariants || item.variants || [],
                modifiers: existingModIds,
                labelColor: item.label_color || '#fbbd05',
                image: item.image_url || item.image || null
            });
        } else if (activeSubTab === 'categories') {
            setCategoryForm({
                name: item.name || '',
                color: item.color || '#fbbd05'
            });
        } else if (activeSubTab === 'modifiers') {
            setModifierForm({
                name: item.name || '',
                is_required: !!item.is_required,
                max_selections: item.max_selections || 1,
                options: (item.options && item.options.length > 0) 
                    ? item.options.map(opt => ({ id: opt.id || Math.random(), name: opt.name, price: opt.price }))
                    : [{ id: Date.now(), name: '', price: '' }]
            });
        } else if (activeSubTab === 'discounts') {
            setDiscountForm({
                name: item.name || '',
                type: item.type || 'percentage',
                value: item.value || '',
                restricted: !!item.restricted
            });
        }
        setIsAddModalOpen(true);
    };

    // Request Admin Authorization before saving
    const requestAdminAuth = (actionCallback) => {
        setPendingAction(() => actionCallback);
        setAdminPinInput('');
        setAdminAuthError('');
        if (adminUsersList.length > 0 && !selectedAdminUsername) {
            setSelectedAdminUsername(adminUsersList[0].username);
        }
        setIsAdminAuthModalOpen(true);
    };

    const handleVerifyAdminPin = async (e) => {
        e.preventDefault();
        if (!selectedAdminUsername || !adminPinInput) {
            setAdminAuthError('Please select an admin and enter their PIN.');
            return;
        }

        try {
            const res = await fetch('/api/auth/verify-admin-pin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    username: selectedAdminUsername,
                    pin: adminPinInput
                })
            });

            const data = await res.json();
            if (res.ok && data.success) {
                setIsAdminAuthModalOpen(false);
                if (pendingAction) {
                    pendingAction();
                }
            } else {
                setAdminAuthError(data.error || 'Invalid Administrator PIN.');
            }
        } catch (err) {
            console.error('Error verifying admin pin:', err);
            setAdminAuthError('Failed to verify PIN. Check server connection.');
        }
    };

    // Save Handlers (executed after admin PIN verification)
    const executeSaveProduct = async () => {
        try {
            const payload = {
                branch_id: branchId,
                name: productForm.name,
                category_id: productForm.category_id,
                description: productForm.description,
                is_available: productForm.available,
                sold_by: productForm.soldBy,
                price: parseFloat(productForm.price) || 0,
                cost: parseFloat(productForm.cost) || 0,
                sku: productForm.sku,
                barcode: productForm.barcode,
                is_composite: productForm.isComposite,
                use_production: productForm.useProduction,
                components: productForm.components,
                track_stock: productForm.trackStock,
                in_stock: productForm.trackStock ? (parseInt(productForm.inStock, 10) || 0) : null,
                low_stock: productForm.lowStock ? parseInt(productForm.lowStock, 10) : null,
                hasVariants: productForm.hasVariants,
                generatedVariants: productForm.generatedVariants,
                modifiers: Array.isArray(productForm.modifiers) ? productForm.modifiers.map(m => (typeof m === 'object' ? m.id : m)) : [],
                label_color: productForm.labelColor,
                image_url: productForm.image
            };

            let res;
            if (editingItem) {
                res = await fetch(`/api/products/${editingItem.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } else {
                res = await fetch('/api/products', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            }

            if (res.ok) {
                setIsAddModalOpen(false);
                fetchAllData();
            } else {
                const err = await res.json();
                alert(err.message || err.error || 'Failed to save product');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving product');
        }
    };

    const executeSaveCategory = async () => {
        try {
            const payload = { ...categoryForm, branch_ids: [branchId] };
            let res;
            if (editingItem) {
                res = await fetch(`/api/categories/${editingItem.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } else {
                res = await fetch('/api/categories', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            }
            if (res.ok) {
                setIsAddModalOpen(false);
                fetchAllData();
            } else {
                const err = await res.json();
                alert(err.message || 'Failed to save category');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving category');
        }
    };

    const executeSaveModifier = async () => {
        try {
            const payload = {
                ...modifierForm,
                branch_ids: [branchId],
                options: modifierForm.options.filter(o => o.name.trim() !== '')
            };
            let res;
            if (editingItem) {
                res = await fetch(`/api/modifiers/${editingItem.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } else {
                res = await fetch('/api/modifiers', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            }
            if (res.ok) {
                setIsAddModalOpen(false);
                fetchAllData();
            } else {
                const err = await res.json();
                alert(err.message || 'Failed to save modifier');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving modifier');
        }
    };

    const executeSaveDiscount = async () => {
        try {
            const payload = { ...discountForm, branch_ids: [branchId] };
            let res;
            if (editingItem) {
                res = await fetch(`/api/discounts/${editingItem.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            } else {
                res = await fetch('/api/discounts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
            }
            if (res.ok) {
                setIsAddModalOpen(false);
                fetchAllData();
            } else {
                const err = await res.json();
                alert(err.message || 'Failed to save discount');
            }
        } catch (err) {
            console.error(err);
            alert('Error saving discount');
        }
    };

    // Intercept submit button click to ask for Admin PIN
    const handleFormSubmit = (e) => {
        e.preventDefault();
        if (activeSubTab === 'items') {
            if (!productForm.name.trim()) return alert('Item name is required');
            requestAdminAuth(executeSaveProduct);
        } else if (activeSubTab === 'categories') {
            if (!categoryForm.name.trim()) return alert('Category name is required');
            requestAdminAuth(executeSaveCategory);
        } else if (activeSubTab === 'modifiers') {
            if (!modifierForm.name.trim()) return alert('Modifier name is required');
            requestAdminAuth(executeSaveModifier);
        } else if (activeSubTab === 'discounts') {
            if (!discountForm.name.trim()) return alert('Discount name is required');
            requestAdminAuth(executeSaveDiscount);
        }
    };

    // Filtered lists
    const filteredProducts = useMemo(() => {
        return products.filter(p => {
            const matchesSearch = p.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
                (p.sku && p.sku.toLowerCase().includes(searchTerm.toLowerCase()));
            const matchesCat = selectedCategoryFilter === 'all' || String(p.category_id) === String(selectedCategoryFilter);
            return matchesSearch && matchesCat;
        });
    }, [products, searchTerm, selectedCategoryFilter]);

    const filteredCategories = useMemo(() => {
        return categories.filter(c => c.name?.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [categories, searchTerm]);

    const filteredModifiers = useMemo(() => {
        return modifiers.filter(m => m.name?.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [modifiers, searchTerm]);

    const filteredDiscounts = useMemo(() => {
        return discounts.filter(d => d.name?.toLowerCase().includes(searchTerm.toLowerCase()));
    }, [discounts, searchTerm]);

    // Sub-sidebar items matching tablet POS screenshots
    const subSidebarItems = [
        { id: 'items', label: 'Items', icon: List },
        { id: 'categories', label: 'Categories', icon: Copy },
        { id: 'modifiers', label: 'Modifiers', icon: FileText },
        { id: 'discounts', label: 'Discounts', icon: Tag },
    ];

    return (
        <div className="flex-1 flex flex-col md:flex-row w-full h-full bg-[#1b1c1e] text-gray-200 select-none overflow-hidden font-sans">
            {/* SUB-SIDEBAR (Horizontal on Mobile, Left Column on Desktop) */}
            <div className="w-full md:w-64 md:sm:w-72 border-b md:border-b-0 md:border-r border-white/5 bg-[#17181a] flex flex-col shrink-0">
                {/* Header with back button, hamburger and 'Items' title */}
                <div className="h-14 px-3 flex items-center gap-2 border-b border-white/5 bg-[#141517]">
                    {onBack && (
                        <button 
                            onClick={onBack} 
                            className="p-1.5 text-gray-400 hover:text-white rounded-md hover:bg-white/5 transition-colors cursor-pointer"
                            title="Back to Sales"
                        >
                            <ArrowLeft size={20} />
                        </button>
                    )}
                    <button 
                        onClick={onMenuClick} 
                        className="p-1.5 text-gray-400 hover:text-white rounded-md hover:bg-white/5 transition-colors cursor-pointer"
                        title="Main Menu"
                    >
                        <Menu size={22} />
                    </button>
                    <span className="font-semibold text-lg text-white tracking-wide">Items</span>
                </div>

                {/* Sub-tabs List: Horizontal scroll on mobile, Vertical list on desktop */}
                <div className="flex flex-row md:flex-col overflow-x-auto md:overflow-visible py-1.5 md:py-2 px-2 md:px-0 gap-1 md:gap-0 custom-scrollbar shrink-0">
                    {subSidebarItems.map((tab) => {
                        const Icon = tab.icon;
                        const isActive = activeSubTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                onClick={() => {
                                    setActiveSubTab(tab.id);
                                    setSearchTerm('');
                                    setIsSearchActive(false);
                                }}
                                className={`flex items-center gap-2 md:gap-4 px-3.5 md:px-6 py-2 md:py-3.5 rounded-xl md:rounded-none text-left text-xs md:text-sm font-medium transition-all shrink-0 cursor-pointer ${
                                    isActive 
                                        ? 'bg-butterscotch/15 text-butterscotch font-bold' 
                                        : 'text-gray-400 hover:text-gray-200 hover:bg-white/5'
                                }`}
                            >
                                <Icon size={16} className={`shrink-0 ${isActive ? 'text-butterscotch' : 'text-gray-400'}`} />
                                <span className="whitespace-nowrap">{tab.label}</span>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* MAIN PANE (Right Column / Full Width on Mobile) */}
            <div className="flex-1 flex flex-col h-full bg-[#1b1c1e] relative overflow-hidden w-full min-w-0">
                {/* Top Header Bar */}
                <div className="h-14 px-6 border-b border-white/5 bg-[#17181a] flex items-center justify-between shrink-0">
                    {/* Left: Title or Category Dropdown */}
                    <div className="flex items-center gap-4">
                        {activeSubTab === 'items' ? (
                            <div className="relative">
                                <button 
                                    onClick={() => setIsFilterDropdownOpen(!isFilterDropdownOpen)}
                                    className="flex items-center gap-2 text-white font-medium text-base hover:text-butterscotch transition-colors py-1"
                                >
                                    <span>
                                        {selectedCategoryFilter === 'all' 
                                            ? 'All items' 
                                            : categories.find(c => String(c.id) === String(selectedCategoryFilter))?.name || 'All items'}
                                    </span>
                                    <ChevronDown size={18} className="text-gray-400" />
                                </button>

                                {isFilterDropdownOpen && (
                                    <>
                                        <div 
                                            className="fixed inset-0 z-20" 
                                            onClick={() => setIsFilterDropdownOpen(false)}
                                        />
                                        <div className="absolute top-full left-0 mt-2 w-56 bg-[#212327] border border-white/10 rounded-md shadow-2xl py-1 z-30 max-h-80 overflow-y-auto">
                                            <button
                                                onClick={() => {
                                                    setSelectedCategoryFilter('all');
                                                    setIsFilterDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-2.5 text-sm transition-colors ${
                                                    selectedCategoryFilter === 'all' 
                                                        ? 'bg-white/10 text-butterscotch font-semibold' 
                                                        : 'text-gray-200 hover:bg-white/5'
                                                }`}
                                            >
                                                All items
                                            </button>
                                            {categories.map(cat => (
                                                <button
                                                    key={cat.id}
                                                    onClick={() => {
                                                        setSelectedCategoryFilter(cat.id);
                                                        setIsFilterDropdownOpen(false);
                                                    }}
                                                    className={`w-full text-left px-4 py-2.5 text-sm transition-colors flex items-center justify-between ${
                                                        String(selectedCategoryFilter) === String(cat.id)
                                                            ? 'bg-white/10 text-butterscotch font-semibold' 
                                                            : 'text-gray-200 hover:bg-white/5'
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-2">
                                                        <span 
                                                            className="w-2.5 h-2.5 rounded-full" 
                                                            style={{ backgroundColor: cat.color || '#fbbd05' }}
                                                        />
                                                        <span>{cat.name}</span>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </div>
                        ) : (
                            <span className="text-white font-medium text-base">
                                {activeSubTab === 'categories' && 'Categories'}
                                {activeSubTab === 'modifiers' && 'Modifiers'}
                                {activeSubTab === 'discounts' && 'Discounts'}
                            </span>
                        )}
                    </div>

                    {/* Right: Search Toggle & Input */}
                    <div className="flex items-center gap-3">
                        {isSearchActive ? (
                            <div className="flex items-center bg-black/30 border border-white/10 rounded-md px-3 py-1.5 w-64">
                                <Search size={16} className="text-gray-400 mr-2 shrink-0" />
                                <input
                                    type="text"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    placeholder="Search..."
                                    autoFocus
                                    className="bg-transparent text-white text-sm focus:outline-none w-full"
                                />
                                <button 
                                    onClick={() => {
                                        setSearchTerm('');
                                        setIsSearchActive(false);
                                    }}
                                    className="text-gray-400 hover:text-white ml-1"
                                >
                                    <X size={16} />
                                </button>
                            </div>
                        ) : (
                            <button
                                onClick={() => setIsSearchActive(true)}
                                className="p-2 text-gray-400 hover:text-white rounded-full hover:bg-white/5 transition-colors"
                                title="Search"
                            >
                                <Search size={20} />
                            </button>
                        )}
                    </div>
                </div>

                {/* Content List Area */}
                <div className="flex-1 overflow-y-auto divide-y divide-white/5">
                    {loading ? (
                        <div className="p-12 text-center text-gray-500 text-sm">
                            Loading {activeSubTab}...
                        </div>
                    ) : (
                        <>
                            {/* 1. ITEMS VIEW */}
                            {activeSubTab === 'items' && (
                                filteredProducts.length === 0 ? (
                                    <div className="p-12 text-center text-gray-500 text-sm">
                                        No items found in this branch.
                                    </div>
                                ) : (
                                    filteredProducts.map((product) => {
                                        const variantCount = product.variants ? product.variants.length : (product.generatedVariants?.length || 0);
                                        return (
                                            <div
                                                key={product.id}
                                                onClick={() => openEditModal(product)}
                                                className="px-6 py-4 flex items-center justify-between hover:bg-white/5 cursor-pointer transition-colors"
                                            >
                                                <div className="flex items-center gap-4">
                                                    {/* Gray circle icon or image */}
                                                    <div 
                                                        className="w-10 h-10 rounded-full flex items-center justify-center text-charcoal font-bold overflow-hidden shrink-0"
                                                        style={{ backgroundColor: product.label_color || '#3b3e44', color: product.label_color ? '#1b1c1e' : '#fff' }}
                                                    >
                                                        {product.image_url || product.image ? (
                                                            <img src={product.image_url || product.image} alt={product.name} className="w-full h-full object-cover" />
                                                        ) : (
                                                            <span>{(product.name || '').substring(0, 2).toUpperCase()}</span>
                                                        )}
                                                    </div>
                                                    <div>
                                                        <div className="text-white text-base font-normal">{product.name}</div>
                                                        <div className="text-xs text-gray-400 mt-0.5">
                                                            {product.category_name ? `${product.category_name} • ` : ''}
                                                            ₱{parseFloat(product.price || 0).toFixed(2)}
                                                        </div>
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    {variantCount > 0 ? (
                                                        <span className="text-xs text-gray-400">{variantCount} variants</span>
                                                    ) : (
                                                        <span className="text-xs text-gray-400">
                                                            {product.track_stock ? `${product.in_stock ?? 0} in stock` : ''}
                                                        </span>
                                                    )}
                                                </div>
                                            </div>
                                        );
                                    })
                                )
                            )}

                            {/* 2. CATEGORIES VIEW */}
                            {activeSubTab === 'categories' && (
                                filteredCategories.length === 0 ? (
                                    <div className="p-12 text-center text-gray-500 text-sm">
                                        No categories found.
                                    </div>
                                ) : (
                                    filteredCategories.map((category) => {
                                        const count = products.filter(p => String(p.category_id) === String(category.id)).length;
                                        return (
                                            <div
                                                key={category.id}
                                                onClick={() => openEditModal(category)}
                                                className="px-6 py-4 flex items-center justify-between hover:bg-white/5 cursor-pointer transition-colors"
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div 
                                                        className="w-10 h-10 rounded-full flex items-center justify-center text-charcoal font-bold shrink-0"
                                                        style={{ backgroundColor: category.color || '#fbbd05' }}
                                                    >
                                                        <Copy size={18} />
                                                    </div>
                                                    <div>
                                                        <div className="text-white text-base font-normal">{category.name}</div>
                                                        <div className="text-xs text-gray-400 mt-0.5">
                                                            {count} {count === 1 ? 'item' : 'items'}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )
                            )}

                            {/* 3. MODIFIERS VIEW */}
                            {activeSubTab === 'modifiers' && (
                                filteredModifiers.length === 0 ? (
                                    <div className="p-12 text-center text-gray-500 text-sm">
                                        No modifiers found.
                                    </div>
                                ) : (
                                    filteredModifiers.map((mod) => {
                                        const optionsStr = (mod.options || []).map(o => o.name).filter(Boolean).join(', ');
                                        return (
                                            <div
                                                key={mod.id}
                                                onClick={() => openEditModal(mod)}
                                                className="px-6 py-4 flex items-center justify-between hover:bg-white/5 cursor-pointer transition-colors"
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-butterscotch shrink-0">
                                                        <FileText size={18} />
                                                    </div>
                                                    <div>
                                                        <div className="text-white text-base font-normal">{mod.name}</div>
                                                        <div className="text-xs text-gray-400 mt-0.5 max-w-md truncate">
                                                            {optionsStr || 'No options configured'}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })
                                )
                            )}

                            {/* 4. DISCOUNTS VIEW */}
                            {activeSubTab === 'discounts' && (
                                filteredDiscounts.length === 0 ? (
                                    <div className="p-12 text-center text-gray-500 text-sm">
                                        No discounts found.
                                    </div>
                                ) : (
                                    filteredDiscounts.map((disc) => {
                                        const displayVal = disc.type === 'percentage' ? `${disc.value}%` : `₱${parseFloat(disc.value || 0).toFixed(2)}`;
                                        return (
                                            <div
                                                key={disc.id}
                                                onClick={() => openEditModal(disc)}
                                                className="px-6 py-4 flex items-center justify-between hover:bg-white/5 cursor-pointer transition-colors"
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-butterscotch shrink-0">
                                                        <Tag size={18} />
                                                    </div>
                                                    <div>
                                                        <div className="text-white text-base font-normal">{disc.name}</div>
                                                        {disc.restricted && (
                                                            <div className="text-[10px] text-amber-400 uppercase font-semibold">Manager Only</div>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="text-sm text-gray-300 font-medium">
                                                    {displayVal}
                                                </div>
                                            </div>
                                        );
                                    })
                                )
                            )}
                        </>
                    )}
                </div>

                {/* FLOATING ACTION BUTTON (+) in Butterscotch Gold */}
                <button
                    onClick={openAddModal}
                    className="absolute bottom-6 right-6 w-14 h-14 bg-butterscotch hover:bg-[#e5aa00] text-charcoal font-black rounded-full flex items-center justify-center shadow-2xl transition-transform active:scale-95 z-10"
                    title={`Add ${activeSubTab.slice(0, -1)}`}
                >
                    <Plus size={28} />
                </button>
            </div>

            {/* FULL EDIT / ADD ITEM MODAL (Rich like AdminProducts) */}
            {isAddModalOpen && (
                <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-6">
                    <div className="bg-[#1e2023] border border-white/10 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] animate-fade-in-up">
                        {/* Header */}
                        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between bg-[#17181a]">
                            <h3 className="text-xl font-bold text-butterscotch capitalize flex items-center gap-2">
                                {editingItem ? `Edit ${activeSubTab.slice(0, -1)}` : `New ${activeSubTab.slice(0, -1)}`}
                            </h3>
                            <button 
                                onClick={() => setIsAddModalOpen(false)}
                                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 transition-colors"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-8 flex-1">
                            {/* ITEM FORM - Full Admin Edition */}
                            {activeSubTab === 'items' && (
                                <form id="item-form" onSubmit={handleFormSubmit} className="space-y-8">
                                    {/* 1. Basic Information */}
                                    <div>
                                        <h4 className="text-sm font-bold text-butterscotch uppercase tracking-wider mb-4">1. Basic Information</h4>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Product Name *</label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={productForm.name}
                                                    onChange={e => {
                                                        const name = e.target.value;
                                                        const autoSku = name.toUpperCase().replace(/\s+/g, '-').substring(0, 10);
                                                        setProductForm({ 
                                                            ...productForm, 
                                                            name, 
                                                            sku: productForm.sku ? productForm.sku : autoSku 
                                                        });
                                                    }}
                                                    placeholder="e.g. Classic Cheeseburger"
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Category *</label>
                                                <select
                                                    value={productForm.category_id}
                                                    onChange={e => setProductForm({ ...productForm, category_id: e.target.value })}
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                                >
                                                    <option value="">No Category</option>
                                                    {categories.map(c => (
                                                        <option key={c.id} value={c.id} className="text-gray-900">{c.name}</option>
                                                    ))}
                                                </select>
                                            </div>
                                        </div>

                                        <div className="mb-4">
                                            <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Description</label>
                                            <textarea
                                                rows="2"
                                                value={productForm.description}
                                                onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                                                placeholder="Brief description of the product..."
                                                className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                            />
                                        </div>

                                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-4">
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Available for Sale</label>
                                                <label className="relative inline-flex items-center cursor-pointer mt-1">
                                                    <input 
                                                        type="checkbox" 
                                                        className="sr-only peer" 
                                                        checked={productForm.available} 
                                                        onChange={e => setProductForm({ ...productForm, available: e.target.checked })} 
                                                    />
                                                    <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-butterscotch"></div>
                                                </label>
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Sold By</label>
                                                <select
                                                    value={productForm.soldBy}
                                                    onChange={e => setProductForm({ ...productForm, soldBy: e.target.value })}
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-butterscotch"
                                                >
                                                    <option value="each" className="text-gray-900">Each</option>
                                                    <option value="weight" className="text-gray-900">Weight/Volume</option>
                                                </select>
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Cost (₱)</label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    value={productForm.cost}
                                                    onChange={e => setProductForm({ ...productForm, cost: e.target.value })}
                                                    placeholder="0.00"
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-butterscotch"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Price (₱) *</label>
                                                <input
                                                    type="number"
                                                    step="0.01"
                                                    required
                                                    value={productForm.price}
                                                    onChange={e => setProductForm({ ...productForm, price: e.target.value })}
                                                    placeholder="0.00"
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-butterscotch"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">SKU</label>
                                                <input
                                                    type="text"
                                                    value={productForm.sku}
                                                    onChange={e => setProductForm({ ...productForm, sku: e.target.value.toUpperCase() })}
                                                    placeholder="SKU"
                                                    className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-butterscotch"
                                                />
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Barcode (EAN-13)</label>
                                                <input
                                                    type="text"
                                                    readOnly
                                                    value={productForm.barcode}
                                                    className="w-full bg-black/20 border border-white/5 rounded-xl px-3 py-2 text-gray-400 cursor-not-allowed"
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    {/* 2. Inventory & Stock */}
                                    <div className="pt-6 border-t border-white/10">
                                        <h4 className="text-sm font-bold text-butterscotch uppercase tracking-wider mb-4">2. Inventory</h4>
                                        <div className="flex items-center gap-4 bg-black/20 p-4 rounded-xl border border-white/5 mb-4">
                                            <label className="relative inline-flex items-center cursor-pointer">
                                                <input 
                                                    type="checkbox" 
                                                    className="sr-only peer" 
                                                    checked={productForm.trackStock} 
                                                    onChange={e => setProductForm({ ...productForm, trackStock: e.target.checked })} 
                                                />
                                                <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-butterscotch"></div>
                                            </label>
                                            <div>
                                                <p className="font-bold text-white text-sm">Track Stock in this branch</p>
                                                <p className="text-xs text-gray-400">Monitor stock levels and receive low-stock alerts.</p>
                                            </div>
                                        </div>

                                        {productForm.trackStock && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pl-4 border-l-2 border-butterscotch">
                                                <div>
                                                    <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Current Stock</label>
                                                    <input
                                                        type="number"
                                                        value={productForm.inStock}
                                                        onChange={e => setProductForm({ ...productForm, inStock: e.target.value })}
                                                        placeholder="0"
                                                        className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                                    />
                                                </div>
                                                <div>
                                                    <label className="block text-xs uppercase font-bold text-gray-400 mb-1.5">Low Stock Threshold</label>
                                                    <input
                                                        type="number"
                                                        value={productForm.lowStock}
                                                        onChange={e => setProductForm({ ...productForm, lowStock: e.target.value })}
                                                        placeholder="e.g. 5"
                                                        className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* 3. Variants */}
                                    <div className="pt-6 border-t border-white/10">
                                        <h4 className="text-sm font-bold text-butterscotch uppercase tracking-wider mb-4">3. Variants</h4>
                                        <div className="flex items-center gap-4 bg-black/20 p-4 rounded-xl border border-white/5 mb-4">
                                            <label className="relative inline-flex items-center cursor-pointer">
                                                <input 
                                                    type="checkbox" 
                                                    className="sr-only peer" 
                                                    checked={productForm.hasVariants} 
                                                    onChange={e => setProductForm({ ...productForm, hasVariants: e.target.checked })} 
                                                />
                                                <div className="w-11 h-6 bg-white/10 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-butterscotch"></div>
                                            </label>
                                            <div>
                                                <p className="font-bold text-white text-sm">Multiple options (Sizes, Flavors)</p>
                                                <p className="text-xs text-gray-400">Configure variant options with separate pricing and stock.</p>
                                            </div>
                                        </div>

                                        {productForm.hasVariants && (
                                            <div className="pl-4 border-l-2 border-butterscotch space-y-4">
                                                {productForm.variantOptions.map((opt, idx) => (
                                                    <div key={idx} className="grid grid-cols-12 gap-3 items-end">
                                                        <div className="col-span-4">
                                                            <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Option Name</label>
                                                            <input
                                                                type="text"
                                                                value={opt.name}
                                                                onChange={e => {
                                                                    const newOpts = [...productForm.variantOptions];
                                                                    newOpts[idx].name = e.target.value;
                                                                    setProductForm({ ...productForm, variantOptions: newOpts });
                                                                }}
                                                                placeholder="e.g. Size"
                                                                className="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-butterscotch"
                                                            />
                                                        </div>
                                                        <div className="col-span-7">
                                                            <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Values (comma-separated)</label>
                                                            <input
                                                                type="text"
                                                                value={opt.values}
                                                                onChange={e => {
                                                                    const newOpts = [...productForm.variantOptions];
                                                                    newOpts[idx].values = e.target.value;
                                                                    setProductForm({ ...productForm, variantOptions: newOpts });
                                                                }}
                                                                placeholder="Small, Medium, Large"
                                                                className="w-full bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-butterscotch"
                                                            />
                                                        </div>
                                                        <div className="col-span-1 pb-1">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setProductForm({
                                                                        ...productForm,
                                                                        variantOptions: productForm.variantOptions.filter((_, i) => i !== idx)
                                                                    });
                                                                }}
                                                                className="text-red-400 hover:text-red-300 p-1"
                                                            >
                                                                <Trash2 size={18} />
                                                            </button>
                                                        </div>
                                                    </div>
                                                ))}

                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setProductForm({
                                                            ...productForm,
                                                            variantOptions: [...productForm.variantOptions, { name: '', values: '' }]
                                                        });
                                                    }}
                                                    className="text-xs text-butterscotch hover:underline font-bold flex items-center gap-1"
                                                >
                                                    <Plus size={14} /> Add option
                                                </button>

                                                {productForm.generatedVariants.length > 0 && (
                                                    <div className="mt-4 bg-black/30 rounded-xl overflow-hidden border border-white/5">
                                                        <table className="w-full text-xs text-left text-gray-300">
                                                            <thead className="bg-white/5 uppercase text-gray-400">
                                                                <tr>
                                                                    <th className="px-3 py-2">Variant</th>
                                                                    <th className="px-3 py-2">Price (₱)</th>
                                                                    <th className="px-3 py-2">Stock</th>
                                                                    <th className="px-3 py-2">SKU</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-white/5">
                                                                {productForm.generatedVariants.map((v, i) => (
                                                                    <tr key={v.id || i}>
                                                                        <td className="px-3 py-2 font-medium text-white">{v.name}</td>
                                                                        <td className="px-3 py-2">
                                                                            <input
                                                                                type="number"
                                                                                step="0.01"
                                                                                value={v.price}
                                                                                onChange={e => {
                                                                                    const copy = [...productForm.generatedVariants];
                                                                                    copy[i].price = e.target.value;
                                                                                    setProductForm({ ...productForm, generatedVariants: copy });
                                                                                }}
                                                                                className="w-20 bg-black/40 border border-white/10 rounded px-2 py-1 text-white"
                                                                            />
                                                                        </td>
                                                                        <td className="px-3 py-2">
                                                                            <input
                                                                                type="number"
                                                                                value={v.stock}
                                                                                onChange={e => {
                                                                                    const copy = [...productForm.generatedVariants];
                                                                                    copy[i].stock = e.target.value;
                                                                                    setProductForm({ ...productForm, generatedVariants: copy });
                                                                                }}
                                                                                className="w-16 bg-black/40 border border-white/10 rounded px-2 py-1 text-white"
                                                                            />
                                                                        </td>
                                                                        <td className="px-3 py-2">
                                                                            <input
                                                                                type="text"
                                                                                value={v.sku}
                                                                                onChange={e => {
                                                                                    const copy = [...productForm.generatedVariants];
                                                                                    copy[i].sku = e.target.value;
                                                                                    setProductForm({ ...productForm, generatedVariants: copy });
                                                                                }}
                                                                                className="w-full bg-black/40 border border-white/10 rounded px-2 py-1 text-white"
                                                                            />
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </div>
                                        )}
                                    </div>

                                    {/* 4. Modifiers */}
                                    <div className="pt-6 border-t border-white/10">
                                        <h4 className="text-sm font-bold text-butterscotch uppercase tracking-wider mb-4">4. Add-ons & Modifiers</h4>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                            {modifiers.length === 0 ? (
                                                <p className="text-xs text-gray-500 col-span-full">No modifiers available in this branch.</p>
                                            ) : (
                                                modifiers.map(mod => {
                                                    const isSelected = productForm.modifiers?.includes(mod.id);
                                                    return (
                                                        <div
                                                            key={mod.id}
                                                            onClick={() => {
                                                                setProductForm(prev => ({
                                                                    ...prev,
                                                                    modifiers: isSelected 
                                                                        ? prev.modifiers.filter(m => m !== mod.id)
                                                                        : [...(prev.modifiers || []), mod.id]
                                                                }));
                                                            }}
                                                            className={`p-3 rounded-xl border cursor-pointer transition-all ${
                                                                isSelected 
                                                                    ? 'bg-butterscotch/15 border-butterscotch' 
                                                                    : 'bg-black/20 border-white/5 hover:border-white/20'
                                                            }`}
                                                        >
                                                            <div className="flex items-center gap-3">
                                                                <div className={`w-4 h-4 rounded border flex items-center justify-center ${
                                                                    isSelected ? 'bg-butterscotch border-butterscotch' : 'border-gray-500'
                                                                }`}>
                                                                    {isSelected && <div className="w-2 h-2 bg-charcoal rounded-sm" />}
                                                                </div>
                                                                <div>
                                                                    <p className={`text-xs font-bold ${isSelected ? 'text-butterscotch' : 'text-white'}`}>{mod.name}</p>
                                                                    <p className="text-[10px] text-gray-400">{mod.is_required ? 'Required' : 'Optional'}</p>
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    </div>

                                    {/* 5. POS Representation & Photo */}
                                    <div className="pt-6 border-t border-white/10">
                                        <h4 className="text-sm font-bold text-butterscotch uppercase tracking-wider mb-4">5. POS Representation</h4>
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-2">Button Label Color</label>
                                                <div className="flex items-center gap-3">
                                                    {LABEL_COLORS.map(color => (
                                                        <button
                                                            key={color}
                                                            type="button"
                                                            onClick={() => setProductForm({ ...productForm, labelColor: color })}
                                                            className={`w-8 h-8 rounded-full transition-transform ${
                                                                productForm.labelColor === color ? 'ring-2 ring-white scale-110 shadow-lg' : 'opacity-70 hover:opacity-100'
                                                            }`}
                                                            style={{ backgroundColor: color }}
                                                        />
                                                    ))}
                                                </div>
                                            </div>
                                            <div>
                                                <label className="block text-xs uppercase font-bold text-gray-400 mb-2">Product Image</label>
                                                <div className="flex items-center gap-4">
                                                    {productForm.image ? (
                                                        <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-white/10 group">
                                                            <img src={productForm.image} alt="Preview" className="w-full h-full object-cover" />
                                                            <div className="absolute inset-0 bg-black/50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                                                <button 
                                                                    type="button" 
                                                                    onClick={() => setProductForm({ ...productForm, image: null })} 
                                                                    className="text-red-400 hover:text-red-300"
                                                                >
                                                                    <Trash2 size={18} />
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div 
                                                            onClick={() => imageInputRef.current.click()} 
                                                            className="w-20 h-20 rounded-xl border-2 border-dashed border-white/20 flex flex-col items-center justify-center text-gray-400 hover:border-butterscotch hover:text-butterscotch cursor-pointer transition-colors"
                                                        >
                                                            <Upload size={20} className="mb-1" />
                                                            <span className="text-[9px] uppercase font-bold">Upload</span>
                                                        </div>
                                                    )}
                                                    <input 
                                                        type="file" 
                                                        accept="image/*" 
                                                        ref={imageInputRef} 
                                                        onChange={(e) => {
                                                            const file = e.target.files[0];
                                                            if (file) {
                                                                const reader = new FileReader();
                                                                reader.onloadend = () => setProductForm({ ...productForm, image: reader.result });
                                                                reader.readAsDataURL(file);
                                                            }
                                                        }} 
                                                        className="hidden" 
                                                    />
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                </form>
                            )}

                            {/* CATEGORY FORM */}
                            {activeSubTab === 'categories' && (
                                <form id="cat-form" onSubmit={handleFormSubmit} className="space-y-4">
                                    <div>
                                        <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Category Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={categoryForm.name}
                                            onChange={e => setCategoryForm({ ...categoryForm, name: e.target.value })}
                                            placeholder="e.g. Beverages, Mains, Desserts"
                                            className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs uppercase font-bold text-gray-400 mb-2">Color Label</label>
                                        <div className="flex items-center gap-3">
                                            {LABEL_COLORS.map(color => (
                                                <button
                                                    type="button"
                                                    key={color}
                                                    onClick={() => setCategoryForm({ ...categoryForm, color })}
                                                    className={`w-8 h-8 rounded-full border-2 transition-transform ${
                                                        categoryForm.color === color ? 'scale-110 border-white' : 'border-transparent hover:scale-105'
                                                    }`}
                                                    style={{ backgroundColor: color }}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                </form>
                            )}

                            {/* MODIFIER FORM */}
                            {activeSubTab === 'modifiers' && (
                                <form id="mod-form" onSubmit={handleFormSubmit} className="space-y-4">
                                    <div>
                                        <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Modifier Set Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={modifierForm.name}
                                            onChange={e => setModifierForm({ ...modifierForm, name: e.target.value })}
                                            placeholder="e.g. Cheese Options, Spice Level"
                                            className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                        />
                                    </div>

                                    <div className="pt-2">
                                        <div className="flex items-center justify-between mb-2">
                                            <span className="text-xs uppercase font-bold text-gray-400">Options</span>
                                            <button
                                                type="button"
                                                onClick={() => setModifierForm({
                                                    ...modifierForm,
                                                    options: [...modifierForm.options, { id: Date.now(), name: '', price: '' }]
                                                })}
                                                className="text-xs text-butterscotch hover:underline font-semibold flex items-center gap-1"
                                            >
                                                <Plus size={14} /> Add Option
                                            </button>
                                        </div>
                                        <div className="space-y-2">
                                            {modifierForm.options.map((opt, idx) => (
                                                <div key={opt.id || idx} className="flex items-center gap-2">
                                                    <input
                                                        type="text"
                                                        value={opt.name}
                                                        onChange={e => {
                                                            const newOpts = [...modifierForm.options];
                                                            newOpts[idx].name = e.target.value;
                                                            setModifierForm({ ...modifierForm, options: newOpts });
                                                        }}
                                                        placeholder="Option name (e.g. Extra Cheese)"
                                                        className="flex-1 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-butterscotch"
                                                    />
                                                    <input
                                                        type="number"
                                                        step="0.01"
                                                        value={opt.price}
                                                        onChange={e => {
                                                            const newOpts = [...modifierForm.options];
                                                            newOpts[idx].price = e.target.value;
                                                            setModifierForm({ ...modifierForm, options: newOpts });
                                                        }}
                                                        placeholder="+ Price"
                                                        className="w-24 bg-black/30 border border-white/10 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-butterscotch"
                                                    />
                                                    {modifierForm.options.length > 1 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                const newOpts = modifierForm.options.filter((_, i) => i !== idx);
                                                                setModifierForm({ ...modifierForm, options: newOpts });
                                                            }}
                                                            className="text-red-400 hover:text-red-300 p-1"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </form>
                            )}

                            {/* DISCOUNT FORM */}
                            {activeSubTab === 'discounts' && (
                                <form id="disc-form" onSubmit={handleFormSubmit} className="space-y-4">
                                    <div>
                                        <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Discount Name *</label>
                                        <input
                                            type="text"
                                            required
                                            value={discountForm.name}
                                            onChange={e => setDiscountForm({ ...discountForm, name: e.target.value })}
                                            placeholder="e.g. Senior Citizen, Staff 10%"
                                            className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                        />
                                    </div>

                                    <div className="grid grid-cols-2 gap-3">
                                        <div>
                                            <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Type</label>
                                            <select
                                                value={discountForm.type}
                                                onChange={e => setDiscountForm({ ...discountForm, type: e.target.value })}
                                                className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                            >
                                                <option value="percentage">Percentage (%)</option>
                                                <option value="fixed">Fixed Amount (₱)</option>
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs uppercase font-bold text-gray-400 mb-1">Value *</label>
                                            <input
                                                type="number"
                                                step="0.01"
                                                required
                                                value={discountForm.value}
                                                onChange={e => setDiscountForm({ ...discountForm, value: e.target.value })}
                                                placeholder={discountForm.type === 'percentage' ? '10' : '50.00'}
                                                className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-butterscotch"
                                            />
                                        </div>
                                    </div>

                                    <div className="pt-2">
                                        <label className="flex items-center gap-3 cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={discountForm.restricted}
                                                onChange={e => setDiscountForm({ ...discountForm, restricted: e.target.checked })}
                                                className="w-4 h-4 rounded text-butterscotch focus:ring-0 bg-black/30 border-white/10"
                                            />
                                            <span className="text-sm font-medium text-gray-300">Restricted (Manager approval required)</span>
                                        </label>
                                    </div>
                                </form>
                            )}
                        </div>

                        {/* Modal Footer */}
                        <div className="px-6 py-4 border-t border-white/10 bg-[#17181a] flex items-center justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsAddModalOpen(false)}
                                className="px-5 py-2.5 text-sm font-medium text-gray-300 hover:text-white transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                form={
                                    activeSubTab === 'items' ? 'item-form' :
                                    activeSubTab === 'categories' ? 'cat-form' :
                                    activeSubTab === 'modifiers' ? 'mod-form' : 'disc-form'
                                }
                                className="px-7 py-2.5 bg-butterscotch hover:bg-[#e5aa00] text-charcoal font-bold text-sm rounded-xl transition-colors shadow-lg flex items-center gap-2"
                            >
                                <Lock size={16} /> {editingItem ? 'Save Changes' : 'Create'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ADMINISTRATOR POS PIN AUTHORIZATION MODAL */}
            {isAdminAuthModalOpen && (
                <div className="fixed inset-0 bg-black/80 backdrop-blur-md z-[60] flex items-center justify-center p-4">
                    <div className="bg-[#1e2023] border border-butterscotch/40 rounded-2xl w-full max-w-md shadow-2xl p-6 relative animate-fade-in-up">
                        <button
                            onClick={() => setIsAdminAuthModalOpen(false)}
                            className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg"
                        >
                            <X size={20} />
                        </button>

                        <div className="flex items-center gap-3 mb-4">
                            <div className="w-12 h-12 rounded-xl bg-butterscotch/15 text-butterscotch flex items-center justify-center">
                                <ShieldAlert size={26} />
                            </div>
                            <div>
                                <h3 className="text-lg font-bold text-white">Administrator Authorization</h3>
                                <p className="text-xs text-gray-400">POS Admin PIN required to save item progress</p>
                            </div>
                        </div>

                        {adminAuthError && (
                            <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-center gap-2">
                                <AlertCircle size={16} className="shrink-0" />
                                <span>{adminAuthError}</span>
                            </div>
                        )}

                        <form onSubmit={handleVerifyAdminPin} className="space-y-4">
                            {/* 1. Who is the admin user? */}
                            <div>
                                <label className="block text-xs uppercase font-bold text-gray-300 mb-1.5 flex items-center gap-1.5">
                                    <UserCheck size={14} className="text-butterscotch" /> Select Administrator User *
                                </label>
                                <select
                                    required
                                    value={selectedAdminUsername}
                                    onChange={e => setSelectedAdminUsername(e.target.value)}
                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-butterscotch text-sm font-medium"
                                >
                                    {adminUsersList.length === 0 && (
                                        <option value="">No admin users found</option>
                                    )}
                                    {adminUsersList.map(admin => (
                                        <option key={admin.id} value={admin.username} className="text-gray-900">
                                            {admin.name || admin.username} ({admin.role_name || 'Admin'})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            {/* 2. Admin PIN entry */}
                            <div>
                                <label className="block text-xs uppercase font-bold text-gray-300 mb-1.5 flex items-center gap-1.5">
                                    <KeyRound size={14} className="text-butterscotch" /> Administrator PIN *
                                </label>
                                <input
                                    type="password"
                                    required
                                    autoFocus
                                    maxLength="6"
                                    value={adminPinInput}
                                    onChange={e => setAdminPinInput(e.target.value)}
                                    placeholder="Enter 4 or 6-digit PIN"
                                    className="w-full bg-black/40 border border-white/15 rounded-xl px-4 py-3 text-white text-center text-xl tracking-widest focus:outline-none focus:border-butterscotch"
                                />
                            </div>

                            {/* Quick PIN Keypad on Tablets */}
                            <div className="grid grid-cols-3 gap-2 pt-2">
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(num => (
                                    <button
                                        key={num}
                                        type="button"
                                        onClick={() => setAdminPinInput(prev => prev.length < 6 ? prev + num : prev)}
                                        className="h-12 bg-white/5 hover:bg-white/10 active:bg-butterscotch/20 text-white font-bold rounded-xl text-lg transition-colors border border-white/5"
                                    >
                                        {num}
                                    </button>
                                ))}
                                <button
                                    type="button"
                                    onClick={() => setAdminPinInput('')}
                                    className="h-12 bg-white/5 hover:bg-white/10 text-red-400 font-bold rounded-xl text-sm transition-colors border border-white/5"
                                >
                                    CLEAR
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setAdminPinInput(prev => prev.length < 6 ? prev + '0' : prev)}
                                    className="h-12 bg-white/5 hover:bg-white/10 active:bg-butterscotch/20 text-white font-bold rounded-xl text-lg transition-colors border border-white/5"
                                >
                                    0
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setAdminPinInput(prev => prev.slice(0, -1))}
                                    className="h-12 bg-white/5 hover:bg-white/10 text-gray-300 font-bold rounded-xl text-sm transition-colors border border-white/5"
                                >
                                    ⌫
                                </button>
                            </div>

                            <div className="flex items-center gap-3 pt-3">
                                <button
                                    type="button"
                                    onClick={() => setIsAdminAuthModalOpen(false)}
                                    className="flex-1 py-3 text-sm text-gray-400 hover:text-white rounded-xl transition-colors border border-white/10"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="flex-1 py-3 bg-butterscotch hover:bg-[#e5aa00] text-charcoal font-bold rounded-xl text-sm transition-colors shadow-lg"
                                >
                                    Authorize &amp; Save
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
