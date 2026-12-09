import React, { useState, useEffect } from 'react';
import { 
    Menu, 
    Search, 
    UserPlus, 
    MoreVertical, 
    ChevronDown, 
    Grid,
    Clock,
    LogOut,
    ShoppingCart,
    Trash2,
    X,
    CheckCircle2,
    ArrowRightLeft,
    ArrowLeft,
    ArrowRight,
    UserCircle,
    CheckSquare,
    Square,
    Edit3,
    Split,
    RefreshCw,
    MessageSquare,
    Minus,
    Plus,
    LayoutGrid,
    ChevronRight,
    AlertCircle,
    Wifi,
    WifiOff
} from 'lucide-react';
import ShiftManagement from './ShiftManagement';
import ItemsGrid from './ItemsGrid';
import SplitTicketModal from './SplitTicketModal';
import AddItemModal from './AddItemModal';
import CustomerSelectionModal from './CustomerSelectionModal';
import CheckoutModal from './CheckoutModal';
import PosReceiptsView from './PosReceiptsView';
import TableSelectorModal from './TableSelectorModal';
import POSSettings from './POSSettings';
import SwipeableCartItem from './SwipeableCartItem';
import TicketSavePrintModal from './TicketSavePrintModal';
import ProductOptionsModal from './ProductOptionsModal';
import TicketNamePromptModal from './TicketNamePromptModal';
import PosItemsView from './PosItemsView';
import PullToRefresh from './PullToRefresh';
import { useAuth } from '../context/AuthContext';
import { cacheEntity, getCachedEntity, syncOfflineOrders, submitOrderWithOfflineFallback, getOfflineOrders, startOfflineSyncTimer } from '../utils/offlineQueue';
import { normalizeTax, readJsonArray } from '../utils/apiData';
import { calculatePosMoney, hydrateSavedDiscount, validateCartStock } from '../utils/posMoney';
import { resolveOccupiedTableAction, canExecuteMoveOrMerge } from '../utils/tableFlow';
import { hydrateReturnedOrderItems, resolvePersistentOrderItemId, withExpectedOrderVersion } from '../utils/kdsAndSaving';
import { clearCashierDraft, readCashierDraft, writeCashierDraft } from '../utils/draftSession';

export default function PosTerminal() {
    const { cashier, logout } = useAuth();

    // --- Navigation & View State ---
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [isShiftOpen, setIsShiftOpen] = useState(false);
    const [currentShift, setCurrentShift] = useState(null);
    const [currentView, setCurrentViewState] = useState(() => {
        return window.history.state?.view || 'Sales';
    });

    // --- Modal & Table State ---
    const [isSaving, setIsSaving] = useState(false);
    const [voidAuthModal, setVoidAuthModal] = useState({ open: false, ticketId: null, reason: '', manager_pin: '', error: '' });
    const [isTableSelectorModalOpen, setIsTableSelectorModalOpen] = useState(false);

    // Automatic short-poll catalog refresh every 30s so price/availability updates reach open POS
    useEffect(() => {
        if (!cashier?.activeBranch?.id) return;
        const timer = setInterval(() => {
            setCatalogRefreshKey(k => k + 1);
        }, 30000);
        return () => clearInterval(timer);
    }, [cashier?.activeBranch?.id]);
    const [allTables, setAllTables] = useState([]);
    const [ticketNamePrompt, setTicketNamePrompt] = useState(null);
    const [ticketSavePrintModal, setTicketSavePrintModal] = useState({
        isOpen: false,
        ticketDetails: null,
        initialStatus: { kitchen: 'printing', counter: 'printing', kitchenError: '', counterError: '' }
    });

    // --- Cart & Tax & Dining State (with auto-draft recovery) ---
    const [cart, setCart] = useState(() => {
        return readCashierDraft(sessionStorage, cashier?.id, 'cart', []);
    });
    const [taxes, setTaxes] = useState([]);
    const [diningOptions, setDiningOptions] = useState([]);
    const [selectedDiningOption, setSelectedDiningOption] = useState(null);
    const [isDiningDropdownOpen, setIsDiningDropdownOpen] = useState(false);
    const [activeDiscount, setActiveDiscount] = useState(() => {
        return readCashierDraft(sessionStorage, cashier?.id, 'discount', null);
    });
    const [cartCustomer, setCartCustomer] = useState(() => {
        return readCashierDraft(sessionStorage, cashier?.id, 'customer', null);
    });
    const [durableDraftReady, setDurableDraftReady] = useState(false);
    const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);

    // --- Open Tickets State ---
    const [activeOpenTicket, setActiveOpenTicket] = useState(null);
    const [isSaveTicketModalOpen, setIsSaveTicketModalOpen] = useState(false);
    const [isOpenTicketsModalOpen, setIsOpenTicketsModalOpen] = useState(false);
    const [openTicketsConfig, setOpenTicketsConfig] = useState(null);
    const [openTicketsList, setOpenTicketsList] = useState([]);

    // --- Split & Ticket Actions ---
    const [isTicketDropdownOpen, setIsTicketDropdownOpen] = useState(false);
    const [isSplitTicketModalOpen, setIsSplitTicketModalOpen] = useState(false);
    const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
    const [isEditTicketOpen, setIsEditTicketOpen] = useState(false);
    const [editTicketName, setEditTicketName] = useState('');
    const [editingCartItem, setEditingCartItem] = useState(null); // { ...item, tempQty, tempComment }
    const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
    const [selectedProductForOptions, setSelectedProductForOptions] = useState(null);
    const [availableDiscounts, setAvailableDiscounts] = useState([]);
    const [editingCustomItem, setEditingCustomItem] = useState(null); // { product, item }
    const [customTicketName, setCustomTicketName] = useState('');
    const [savePrintPrompt, setSavePrintPrompt] = useState(false);
    const [nameCheck, setNameCheck] = useState({ checking: false, exists: false });

    // --- POS Pages & Setup Mode ---
    const [posPages, setPosPages] = useState([]);
    const [activePageId, setActivePageId] = useState(null); // null means 'All items'
    const [setupMode, setSetupMode] = useState(false);
    const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
    const [activeGridSlot, setActiveGridSlot] = useState(null); // { pageId, index }
    const [isPageContextOpen, setIsPageContextOpen] = useState(null); // pageId
    const [contextMenuPos, setContextMenuPos] = useState(null); // { x, y }

    const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
    const [activeTablePreview, setActiveTablePreview] = useState(null);
    const [amountTendered, setAmountTendered] = useState('');
    const [isProcessingCheckout, setIsProcessingCheckout] = useState(false);
    const [toastMessage, setToastMessage] = useState('');
    const [posHomeLayout, setPosHomeLayout] = useState(localStorage.getItem('pos_home_layout') || 'grid');
    const [isConfirmReloadOpen, setIsConfirmReloadOpen] = useState(false);
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const [offlinePendingCount, setOfflinePendingCount] = useState(0);
    const [isSyncingOffline, setIsSyncingOffline] = useState(false);
    const [loadErrors, setLoadErrors] = useState([]);
    const [catalogRefreshKey, setCatalogRefreshKey] = useState(0);
    const [catalogProducts, setCatalogProducts] = useState([]);

    // --- Advanced Open Tickets ---
    const [sortConfig, setSortConfig] = useState({ key: 'created_at', direction: 'desc' });
    const [selectedTicketIds, setSelectedTicketIds] = useState([]);
    const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
    const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
    const [employeesList, setEmployeesList] = useState([]);
    const [deviceInfo, setDeviceInfo] = useState(null);

    // --- Helper Callbacks ---
    const setCurrentView = (view) => {
        if (view === currentView) return;
        window.history.pushState({ view }, '', window.location.pathname);
        setCurrentViewState(view);
    };

    const showToast = (msg) => {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(''), 3000);
    };

    const fetchOpenTicketsData = async () => {
        try {
            const res = await fetch(`/api/orders/open?branch_id=${cashier?.activeBranch?.id || ''}`);
            setOpenTicketsList(await readJsonArray(res, 'Open tickets'));
            setLoadErrors(previous => previous.filter(item => item !== 'open tickets'));
        } catch (err) {
            console.error('Failed to fetch open tickets:', err);
            setLoadErrors(previous => previous.includes('open tickets') ? previous : [...previous, 'open tickets']);
        }
    };

    const handleManualSync = async () => {
        setCatalogRefreshKey(key => key + 1);
        await fetchOpenTicketsData();
        showToast('Catalog and tickets synced');
    };

    // Refresh pending offline queue count
    const refreshOfflineCount = async () => {
        try {
            const list = await getOfflineOrders();
            setOfflinePendingCount(list.length);
        } catch {}
    };

    const handleSort = (key) => {
        let direction = 'asc';
        if (sortConfig.key === key && sortConfig.direction === 'asc') direction = 'desc';
        setSortConfig({ key, direction });
    };

    const toggleTicketSelection = (id, e) => {
        e.stopPropagation();
        setSelectedTicketIds(prev => prev.includes(id) ? prev.filter(tId => tId !== id) : [...prev, id]);
    };

    const sortedOpenTickets = [...openTicketsList].sort((a, b) => {
        if (!sortConfig.key) return 0;
        let aVal = a[sortConfig.key];
        let bVal = b[sortConfig.key];
        if (sortConfig.key === 'ticket_name') { aVal = (aVal || '').toLowerCase(); bVal = (bVal || '').toLowerCase(); }
        else if (sortConfig.key === 'total_amount') { aVal = parseFloat(aVal || 0); bVal = parseFloat(bVal || 0); }
        else if (sortConfig.key === 'created_at') { aVal = new Date(aVal).getTime(); bVal = new Date(bVal).getTime(); }
        else if (sortConfig.key === 'employee_name') { aVal = (aVal || '').toLowerCase(); bVal = (bVal || '').toLowerCase(); }
        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
    });

    // --- Effects ---
    useEffect(() => {
        // Ensure initial state has view
        if (!window.history.state || !window.history.state.view) {
            window.history.replaceState({ view: 'Sales' }, '', window.location.pathname);
        }

        const handlePopState = (e) => {
            const targetView = e.state?.view || 'Sales';
            setCurrentViewState(targetView);
            setIsSidebarOpen(false);
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

    useEffect(() => {
        const handleLayoutChange = () => setPosHomeLayout(localStorage.getItem('pos_home_layout') || 'grid');
        window.addEventListener('pos_home_layout_changed', handleLayoutChange);
        return () => window.removeEventListener('pos_home_layout_changed', handleLayoutChange);
    }, []);

    // Restore the last durable device draft before enabling SQLite auto-save.
    useEffect(() => {
        let cancelled = false;
        setDurableDraftReady(false);
        const deviceId = localStorage.getItem('pos_device_id') || 'unassigned';
        const key = `active_pos_draft:${deviceId}:${cashier?.id ?? 'anon'}`;

        getCachedEntity(key)
            .then((draft) => {
                if (cancelled || !draft) return;
                const sessionCart = readCashierDraft(sessionStorage, cashier?.id, 'cart', []);
                if (sessionCart.length === 0 && Array.isArray(draft.cart) && draft.cart.length > 0) {
                    setCart(draft.cart);
                    setActiveDiscount(draft.activeDiscount || null);
                    setCartCustomer(draft.cartCustomer || null);
                }
            })
            .catch((error) => console.error('Could not restore the local POS draft', error))
            .finally(() => {
                if (!cancelled) setDurableDraftReady(true);
            });

        return () => { cancelled = true; };
    }, [cashier?.id]);

    // Auto-save active unsaved ticket to per-tab session storage and durable
    // SQLite on every cart/customer/discount change.
    useEffect(() => {
        try {
            if (!activeOpenTicket) writeCashierDraft(sessionStorage, cashier?.id, 'cart', cart);
        } catch {}
    }, [cart, activeOpenTicket, cashier?.id]);

    useEffect(() => {
        try {
            writeCashierDraft(sessionStorage, cashier?.id, 'discount', activeDiscount);
        } catch {}
    }, [activeDiscount, cashier?.id]);

    useEffect(() => {
        try {
            writeCashierDraft(sessionStorage, cashier?.id, 'customer', cartCustomer);
        } catch {}
    }, [cartCustomer, cashier?.id]);

    useEffect(() => {
        if (!durableDraftReady || activeOpenTicket) return;
        const deviceId = localStorage.getItem('pos_device_id') || 'unassigned';
        const key = `active_pos_draft:${deviceId}:${cashier?.id ?? 'anon'}`;
        cacheEntity(key, {
            cart,
            activeDiscount,
            cartCustomer,
            savedAt: new Date().toISOString(),
        }).catch((error) => console.error('Could not persist the local POS draft', error));
    }, [cart, activeDiscount, cartCustomer, activeOpenTicket, cashier?.id, durableDraftReady]);

    // Browser-level reload protection when cart has items
    useEffect(() => {
        const handleBeforeUnload = (e) => {
            if (cart.length > 0) {
                e.preventDefault();
                e.returnValue = '';
            }
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [cart]);

    // Auto-sync offline orders when network returns or queue changes
    useEffect(() => {
        refreshOfflineCount();

        const handleOnline = async () => {
            setIsOnline(true);
            setIsSyncingOffline(true);
            try {
                const res = await syncOfflineOrders();
                if (res.synced > 0) {
                    showToast(`Synced ${res.synced} offline order(s)`);
                    fetchOpenTicketsData();
                }
            } finally {
                setIsSyncingOffline(false);
                refreshOfflineCount();
            }
        };

        const handleOffline = () => {
            setIsOnline(false);
            showToast('Operating in Offline Mode');
        };

        const handleQueueChange = () => {
            refreshOfflineCount();
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);
        window.addEventListener('silingan_offline_queue_changed', handleQueueChange);
        const stopSyncTimer = startOfflineSyncTimer(5000);

        // Initial sync if online and has pending queue
        if (navigator.onLine) {
            handleOnline();
        }

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
            window.removeEventListener('silingan_offline_queue_changed', handleQueueChange);
            stopSyncTimer();
        };
    }, []);

    // Intercept keyboard reloads (F5, Ctrl+R, Command+R) and show modern dialog if ticket has unsaved items
    useEffect(() => {
        const handleKeyDown = (e) => {
            if ((e.key === 'F5') || ((e.ctrlKey || e.metaKey) && (e.key === 'r' || e.key === 'R'))) {
                if (cart.length > 0 && !activeOpenTicket) {
                    e.preventDefault();
                    setIsConfirmReloadOpen(true);
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [cart, activeOpenTicket]);
    


    const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const {
        displayTax,
        discountAmount,
        total
    } = calculatePosMoney({ subtotal, discount: activeDiscount, taxes });

    const applyDiscount = (discount) => {
        setActiveDiscount(discount);
        showToast(`Discount "${discount.name}" applied`);
    };

    const addToCart = (product) => {
        // Direct synchronous check for variants or modifiers on the product object
        const hasVariants = Boolean(product.hasVariants && Array.isArray(product.generatedVariants) && product.generatedVariants.length > 0);
        const hasModifiers = Boolean(Array.isArray(product.modifiers) && product.modifiers.length > 0);

        if (hasVariants || hasModifiers) {
            setSelectedProductForOptions(product);
            return;
        }

        const prodId = product.id || product.reference_id;
        const stock = parseFloat(product.in_stock || 0);

        setCart(prevCart => {
            const existingIndex = prevCart.findIndex(item => {
                const itemId = item.id || item.cartItemId;
                return String(itemId) === String(prodId) && !item.variant_id && (!item.selected_modifiers || item.selected_modifiers.length === 0);
            });

            if (existingIndex > -1) {
                const existingItem = prevCart[existingIndex];
                if (stock > 0 && existingItem.quantity >= stock) {
                    showToast(`${product.name} reached available stock limit (${Math.floor(stock)})`);
                    return prevCart;
                }
                const updated = [...prevCart];
                updated[existingIndex] = {
                    ...existingItem,
                    quantity: existingItem.quantity + 1
                };
                return updated;
            }

            if (stock > 0 && stock < 1) {
                showToast(`${product.name} is out of stock`);
                return prevCart;
            }

            return [...prevCart, { 
                ...product, 
                id: prodId,
                cartItemId: String(prodId), 
                quantity: 1, 
                price: parseFloat(product.price || 0), 
                in_stock: stock 
            }];
        });
        showToast(`Added ${product.name} to ticket`);
    };

    const handleAddCustomizedItem = (customizedItem) => {
        setCart(prevCart => {
            // If item has applied discounts from modal, apply them or track them
            if (customizedItem.applied_discounts && customizedItem.applied_discounts.length > 0) {
                // If there's an active discount not yet set, activate the first selected one
                if (!activeDiscount) {
                    setActiveDiscount(customizedItem.applied_discounts[0]);
                }
            }
            return [...prevCart, customizedItem];
        });
        showToast(`Added ${customizedItem.name} to ticket`);
    };

    // Open the proper editor for a ticket line: options modal for variants/modifiers, simple modal otherwise
    const handleEditCartItem = async (item) => {
        const isCustomized = Boolean(item.variant_id || (Array.isArray(item.selected_modifiers) && item.selected_modifiers.length > 0));
        if (isCustomized) {
            let freshProduct = null;
            try {
                const res = await fetch(`/api/products?branch_id=${cashier?.activeBranch?.id || ''}`);
                const list = await readJsonArray(res, 'Products');
                freshProduct = list.find(p => p.id === item.id) || null;
            } catch (e) { console.error(e); }
            if (freshProduct) {
                setEditingCustomItem({ product: freshProduct, item });
                return;
            }
        }
        setEditingCartItem({ ...item, tempQty: item.quantity, tempComment: item.comment || '' });
    };

    const handleReplaceCustomizedItem = (updated) => {
        setCart(prev => prev.map(ci => (ci.cartItemId || ci.id) === (updated.cartItemId) ? { ...ci, ...updated, in_stock: ci.in_stock } : ci));
        showToast(`Updated ${updated.name}`);
    };

    // Save click: already-saved tickets are updated directly without re-asking for a name
    const handleSaveClick = () => {
        fetchOpenTicketsData();
        if (activeOpenTicket) {
            setSavePrintPrompt(true);
        } else {
            setCustomTicketName('');
            setNameCheck({ checking: false, exists: false });
            setIsSaveTicketModalOpen(true);
        }
    };

    // Real-time duplicate ticket name check (per POS device + branch)
    useEffect(() => {
        const name = customTicketName.trim();
        if (!isSaveTicketModalOpen || !name) {
            setNameCheck({ checking: false, exists: false });
            return;
        }
        setNameCheck(prev => ({ ...prev, checking: true }));
        const handle = setTimeout(async () => {
            try {
                const qs = new URLSearchParams({
                    branch_id: cashier?.activeBranch?.id || '',
                    pos_device_id: localStorage.getItem('pos_device_id') || '',
                    name,
                    exclude_id: activeOpenTicket?.id || ''
                });
                const res = await fetch(`/api/orders/check-name?${qs.toString()}`);
                const data = await res.json();
                setNameCheck({ checking: false, exists: !!data.exists });
            } catch (e) {
                setNameCheck({ checking: false, exists: false });
            }
        }, 250);
        return () => clearTimeout(handle);
    }, [customTicketName, isSaveTicketModalOpen]);

    // Normalize items loaded from a saved ticket so they behave like freshly added cart lines
    const hydrateTicketItems = (items) => (items || []).map((item, idx) => {
        const isCustomized = Boolean(item.variant_id || (item.selected_modifiers && item.selected_modifiers.length > 0));
        return {
            ...item,
            ...(isCustomized ? { cartItemId: `${item.id}-${item.variant_id || 'novar'}-${(item.selected_modifiers || []).map(m => m.id).sort().join('-')}-${idx}` } : {}),
            in_stock: 999
        };
    });

    const updateQuantity = (id, delta) => {
        setCart(prevCart => {
            return prevCart.map(item => {
                if ((item.cartItemId || item.id) === id) {
                    const newQty = item.quantity + delta;
                    if (newQty <= 0) return item;
                    if (item.in_stock && newQty > parseFloat(item.in_stock || 0)) {
                        showToast(`Only ${Math.floor(item.in_stock || 0)} in stock`);
                        return item;
                    }
                    return { ...item, quantity: newQty };
                }
                return item;
            }).filter(item => item.quantity > 0);
        });
    };

    const removeFromCart = (id) => {
        if (activeOpenTicket) {
            const targetItem = cart.find(item => (item.cartItemId || item.id) === id);
            setVoidAuthModal({
                open: true,
                mode: 'item',
                ticketId: activeOpenTicket.id,
                itemId: resolvePersistentOrderItemId(targetItem, id),
                cartItemId: id,
                itemAmount: Number(targetItem?.price || 0) * Number(targetItem?.quantity || 1),
                reason: '',
                manager_pin: '',
                error: ''
            });
            return;
        }
        setCart(prevCart => prevCart.filter(item => (item.cartItemId || item.id) !== id));
    };

    const [confirmClearCart, setConfirmClearCart] = useState(false);
    const clearCart = () => {
        if (!confirmClearCart) {
            setConfirmClearCart(true);
            setTimeout(() => setConfirmClearCart(false), 3000);
            return;
        }
        setConfirmClearCart(false);
        setCart([]);
        setCartCustomer(null);
        setActiveDiscount(null);
        clearCashierDraft(sessionStorage, cashier?.id);
    };

    const handleCheckoutComplete = () => {
        setCart([]);
        setCartCustomer(null);
        setAmountTendered('');
        setActiveOpenTicket(null);
        setIsCheckoutModalOpen(false);
        setActiveDiscount(null);
        clearCashierDraft(sessionStorage, cashier?.id);
        fetchOpenTicketsData();
        showToast('Transaction Complete!');
    };

    const handleSaveTicket = async (ticketName, tableId = null, pax = 1, shouldPrint = true) => {
        if (isSaving) return;
        if (!selectedDiningOption) {
            alert('Please select a dining option first!');
            return;
        }
        const stockErrors = validateCartStock(cart, catalogProducts);
        if (stockErrors.length > 0) {
            const first = stockErrors[0];
            showToast(`Insufficient stock for ${first.name} (requested ${first.requested}, available ${first.available})`, 'error');
            return;
        }
        
        setIsSaving(true);
        setIsProcessingCheckout(true);
        try {
            let payload = {
                user_id: cashier.id,
                shift_id: currentShift?.id || null,
                customer_id: cartCustomer?.id || null,
                dining_option_id: selectedDiningOption?.id || null,
                ticket_name: ticketName,
                table_id: tableId || null,
                items: cart,
                total_amount: total,
                status: 'open',
                discount_id: activeDiscount ? activeDiscount.id : null,
                discount_name: activeDiscount?.name || null,
                discount_amount: discountAmount,
                branch_id: cashier?.activeBranch?.id || null,
                pos_device_id: localStorage.getItem('pos_device_id') || null,
                pax: pax || 1
            };
            if (activeOpenTicket) payload = withExpectedOrderVersion(payload, activeOpenTicket);

            const submission = await submitOrderWithOfflineFallback({
                url: activeOpenTicket ? `/api/orders/${activeOpenTicket.id}` : '/api/orders/create',
                method: activeOpenTicket ? 'PUT' : 'POST',
                payload: {
                    ...payload,
                    active_open_ticket_id: activeOpenTicket?.id || null,
                    queue_action: activeOpenTicket ? 'update_ticket' : 'create_order'
                }
            });
            const res = submission.response;
            const data = submission.data;
            const isOfflineSaved = submission.offline;
            payload = submission.payload;
            if (res?.status === 409) {
                    alert(data.error || 'Ticket name already in use on this POS device.');
                    return;
            }

            if (isOfflineSaved || data?.success || res?.ok) {
                const savedOrderId = data.orderId || activeOpenTicket?.id;
                
                // Lookup table name for ticket if tableId is present
                let resolvedTableName = null;
                if (tableId) {
                    const matchedTable = allTables.find(t => t.id === tableId);
                    resolvedTableName = matchedTable ? (matchedTable.combinedName || matchedTable.name) : `Table #${tableId}`;
                }

                const ticketOrderData = {
                    id: savedOrderId,
                    ticket_name: ticketName || (activeOpenTicket?.ticket_name) || `Ticket #${savedOrderId}`,
                    table_name: resolvedTableName,
                    dining_option_name: selectedDiningOption?.name || 'Dine in',
                    cashier_name: cashier?.name || cashier?.username,
                    items: [...cart]
                };

                const ticketReceiptData = {
                    orderId: savedOrderId,
                    receipt_number: `TICKET-${savedOrderId || Date.now().toString().slice(-4)}`,
                    store_name: cashier?.activeBranch?.name || 'SILINGAN GASTRO',
                    branch_address: cashier?.activeBranch?.address || '',
                    branch_phone: cashier?.activeBranch?.phone || '',
                    cashier_name: cashier?.name || cashier?.username,
                    customer_name: cartCustomer?.name || 'Walk-in Guest',
                    dining_option: selectedDiningOption?.name || 'Dine in',
                    items: [...cart],
                    subtotal: subtotal,
                    tax_amount: 0,
                    discount_amount: discountAmount || 0,
                    total_amount: total,
                    footer_text: 'Ticket Saved / Open Order'
                };

                if (shouldPrint) {
                // Open print verification modal in loading/printing state
                setTicketSavePrintModal({
                    isOpen: true,
                    ticketDetails: {
                        order: ticketOrderData,
                        receipt: ticketReceiptData,
                        branch_id: cashier?.activeBranch?.id || null,
                        pos_device_id: localStorage.getItem('pos_device_id') || null
                    },
                    initialStatus: {
                        kitchen: 'printing',
                        counter: 'printing',
                        kitchenError: '',
                        counterError: ''
                    }
                });
                }

                // Clear current ticket cart state
                setIsSaveTicketModalOpen(false);
                setCart([]);
                setCartCustomer(null);
                setActiveDiscount(null);
                setActiveOpenTicket(null);
                fetchOpenTicketsData();

                if (!shouldPrint) {
                    setSavePrintPrompt(false);
                    showToast('Ticket saved');
                    return;
                }

                // Dispatch auto-route printing and update modal with live checker results
                try {
                    const printRes = await fetch('/api/printers/auto-route', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            branch_id: cashier?.activeBranch?.id || null,
                            pos_device_id: localStorage.getItem('pos_device_id') || null,
                            is_saved_ticket: true,
                            order: ticketOrderData,
                            receipt: ticketReceiptData
                        })
                    });
                    const printData = await printRes.json();

                    let kitchenResStatus = 'skipped';
                    let kitchenResError = '';
                    let counterResStatus = 'skipped';
                    let counterResError = '';

                    if (printData.results) {
                        if (printData.results.kitchen) {
                            if (printData.results.kitchen.status === 'printed' || printData.results.kitchen.status === 'printed_on_counter') {
                                kitchenResStatus = 'printed';
                            } else {
                                kitchenResStatus = 'failed';
                                kitchenResError = printData.results.kitchen.error || 'Kitchen print failed';
                            }
                        }
                        if (printData.results.counter) {
                            if (printData.results.counter.status === 'printed' || printData.results.counter.status === 'printed_on_kitchen') {
                                counterResStatus = 'printed';
                            } else {
                                counterResStatus = 'failed';
                                counterResError = printData.results.counter.error || 'Counter print failed';
                            }
                        }
                    } else if (!printData.success) {
                        kitchenResStatus = 'failed';
                        kitchenResError = printData.error || 'Printers unreachable';
                        counterResStatus = 'failed';
                        counterResError = printData.error || 'Printers unreachable';
                    }

                    setTicketSavePrintModal(prev => ({
                        ...prev,
                        initialStatus: {
                            kitchen: kitchenResStatus,
                            counter: counterResStatus,
                            kitchenError: kitchenResError,
                            counterError: counterResError
                        }
                    }));
                } catch (printErr) {
                    setTicketSavePrintModal(prev => ({
                        ...prev,
                        initialStatus: {
                            kitchen: 'failed',
                            counter: 'failed',
                            kitchenError: printErr.message || 'Network error dispatching print',
                            counterError: printErr.message || 'Network error dispatching print'
                        }
                    }));
                }
            } else {
                alert(data.error || 'Failed to save ticket');
            }
        } catch (err) {
            console.error(err);
            alert('An error occurred during saving ticket.');
        } finally {
            setIsSaving(false);
            setIsProcessingCheckout(false);
        }
    };

    // Generate incremental ticket name like "Ticket 1", "Ticket 2", etc.
    const getNextTicketName = () => {
        let maxNum = 0;
        openTicketsList?.forEach(ot => {
            const m = ot.ticket_name?.match(/^Ticket\s+(\d+)$/);
            if (m) maxNum = Math.max(maxNum, parseInt(m[1]));
        });
        return `Ticket ${maxNum + 1}`;
    };

    const handleAddPage = async () => {
        try {
            const currentDeviceId = localStorage.getItem('pos_device_id') || null;
            const currentBranchId = cashier?.activeBranch?.id || null;
            const res = await fetch('/api/pos_pages', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    name: `Page ${posPages.length + 1}`, 
                    sort_order: posPages.length,
                    branch_id: currentBranchId,
                    pos_device_id: currentDeviceId
                })
            });
            if (res.ok) {
                const newPage = await res.json();
                setPosPages([...posPages, newPage]);
                setActivePageId(newPage.id);
            }
        } catch (e) { console.error(e); }
    };

    const handleDeletePage = async (id) => {
        if (!confirm('Are you sure you want to delete this page?')) return;
        try {
            const res = await fetch(`/api/pos_pages/${id}`, { method: 'DELETE' });
            if (res.ok) {
                setPosPages(posPages.filter(p => p.id !== id));
                if (activePageId === id) setActivePageId(null);
                setIsPageContextOpen(null);
            }
        } catch (e) { console.error(e); }
    };

    const handleMovePage = async (index, direction) => {
        if (direction === 'left' && index === 0) return;
        if (direction === 'right' && index === posPages.length - 1) return;

        const newPages = [...posPages];
        const swapIndex = direction === 'left' ? index - 1 : index + 1;
        
        const temp = newPages[index];
        newPages[index] = newPages[swapIndex];
        newPages[swapIndex] = temp;
        
        newPages.forEach((p, i) => p.sort_order = i);
        
        setPosPages(newPages);
        setIsPageContextOpen(null);

        try {
            await Promise.all([
                fetch(`/api/pos_pages/${newPages[index].id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: newPages[index].name, sort_order: newPages[index].sort_order })
                }),
                fetch(`/api/pos_pages/${newPages[swapIndex].id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: newPages[swapIndex].name, sort_order: newPages[swapIndex].sort_order })
                })
            ]);
        } catch (e) {
            console.error('Failed to move page', e);
        }
    };

    useEffect(() => {
        const markLoadError = (label, error) => {
            console.error(`Failed to fetch ${label}:`, error);
            setLoadErrors(previous => previous.includes(label) ? previous : [...previous, label]);
        };
        const clearLoadError = (label) => {
            setLoadErrors(previous => previous.filter(item => item !== label));
        };

        const fetchCurrentShift = async () => {
            try {
                const deviceId = localStorage.getItem('pos_device_id') || '';
                const res = await fetch(`/api/shifts/current?branch_id=${cashier?.activeBranch?.id || ''}&cashier_id=${cashier?.id || ''}&pos_device_id=${deviceId}`);
                if (!res.ok) throw new Error(`Shift status request failed (${res.status})`);
                const data = await res.json();
                if (data.success) {
                    setIsShiftOpen(true);
                    setCurrentShift(data.shift);
                } else {
                    setIsShiftOpen(false);
                    setCurrentShift(null);
                }
                clearLoadError('shift status');
            } catch (err) {
                markLoadError('shift status', err);
            }
        };
        fetchCurrentShift();

        const fetchDeviceInfo = async () => {
            const deviceId = localStorage.getItem('pos_device_id');
            if (deviceId) {
                try {
                    const devRes = await fetch(`/api/pos-devices`);
                    const allDevices = await readJsonArray(devRes, 'POS devices');
                    const matchedDevice = allDevices.find(d => d.id.toString() === deviceId.toString());
                    if (matchedDevice) {
                        setDeviceInfo(matchedDevice);
                    }
                    clearLoadError('POS devices');
                } catch (e) {
                    markLoadError('POS devices', e);
                }
            }
        };
        fetchDeviceInfo();

        const fetchTaxes = async () => {
            try {
                const res = await fetch('/api/taxes');
                const data = await readJsonArray(res, 'Taxes');
                setTaxes(data.map(normalizeTax));
                clearLoadError('taxes');
            } catch (err) {
                markLoadError('taxes', err);
            }
        };
        fetchTaxes();

        const fetchDiningOptions = async () => {
            try {
                const branchId = cashier?.activeBranch?.id || '';
                const res = await fetch(`/api/dining-options?branch_id=${branchId}`);
                const data = await readJsonArray(res, 'Dining options');
                setDiningOptions(data);
                if (data.length > 0) setSelectedDiningOption(data[0]);
                clearLoadError('dining options');
            } catch (err) {
                markLoadError('dining options', err);
            }
        };
        fetchDiningOptions();
        
        const fetchSettings = async () => {
            try {
                const branchId = cashier?.activeBranch?.id || '';
                const res = await fetch(`/api/settings?branch_id=${branchId}`);
                if (res.ok) {
                    const data = await res.json();
                    if (data.openTicketsConfig) {
                        try {
                            let parsed = JSON.parse(data.openTicketsConfig);
                            if (typeof parsed === 'string') parsed = JSON.parse(parsed);
                            setOpenTicketsConfig(parsed);
                        } catch (e) {}
                    }
                }
            } catch (err) {
                console.error('Failed to fetch settings:', err);
            }
        };
        fetchSettings();

        const fetchTables = async () => {
            try {
                const res = await fetch(`/api/tables?branch_id=${cashier?.activeBranch?.id || ''}`);
                const data = await readJsonArray(res, 'Tables');
                setAllTables(data);
                clearLoadError('tables');
            } catch (err) {
                markLoadError('tables', err);
            }
        };
        fetchTables();

        const fetchDiscounts = async () => {
            try {
                const branchId = cashier?.activeBranch?.id || '';
                const res = await fetch(`/api/discounts?branch_id=${branchId}`);
                const data = await readJsonArray(res, 'Discounts');
                setAvailableDiscounts(data);
                clearLoadError('discounts');
            } catch (err) {
                markLoadError('discounts', err);
            }
        };
        fetchDiscounts();

        const fetchPosPages = async () => {
            try {
                const currentDeviceId = localStorage.getItem('pos_device_id') || '';
                const currentBranchId = cashier?.activeBranch?.id || '';
                const res = await fetch(`/api/pos_pages?branch_id=${currentBranchId}&pos_device_id=${currentDeviceId}`);
                const data = await readJsonArray(res, 'POS pages');
                setPosPages(data);
                if (data.length > 0) {
                    // Default to the first page
                    setActivePageId(prev => prev === null ? data[0].id : prev);
                }
                clearLoadError('POS pages');
            } catch (err) {
                markLoadError('POS pages', err);
            }
        };
        fetchPosPages();
    }, [cashier]);

    const handleMoveSlot = async (fromIndex, toIndex) => {
        if (!activePageId) return;
        const fromIdx = Number(fromIndex);
        const toIdx = Number(toIndex);
        if (isNaN(fromIdx) || isNaN(toIdx) || fromIdx === toIdx) return;

        const currentPage = posPages.find(p => p.id === activePageId);
        if (!currentPage) return;

        const currentItems = [...(currentPage.items || [])];
        const fromItem = currentItems.find(i => Number(i.grid_index) === fromIdx);
        const toItem = currentItems.find(i => Number(i.grid_index) === toIdx);

        if (!fromItem) return;

        // Swap or move
        const updatedItems = currentItems.filter(i => Number(i.grid_index) !== fromIdx && Number(i.grid_index) !== toIdx);
        
        // Move fromItem to toIdx
        updatedItems.push({
            ...fromItem,
            grid_index: toIdx
        });

        // If toItem existed, move it to fromIdx (swap)
        if (toItem) {
            updatedItems.push({
                ...toItem,
                grid_index: fromIdx
            });
        }

        // Optimistically update posPages immediately
        const updatedPages = posPages.map(page => {
            if (page.id === activePageId) {
                return { ...page, items: updatedItems };
            }
            return page;
        });
        setPosPages(updatedPages);

        // Persist to backend
        try {
            const payloadItems = updatedItems.map(item => ({
                grid_index: Number(item.grid_index),
                type: item.type,
                reference_id: item.reference_id
            }));

            await fetch(`/api/pos_pages/${activePageId}/items`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ items: payloadItems })
            });

            // Refresh to ensure synced joins
            const currentDeviceId = localStorage.getItem('pos_device_id') || '';
            const currentBranchId = cashier?.activeBranch?.id || '';
            const refreshRes = await fetch(`/api/pos_pages?branch_id=${currentBranchId}&pos_device_id=${currentDeviceId}`);
            if (refreshRes.ok) {
                setPosPages(await readJsonArray(refreshRes, 'POS pages'));
            }
            showToast('Slot updated!');
        } catch (err) {
            console.error('Failed to move slot:', err);
        }
    };

    const handleSalesBack = () => {
        if (currentView !== 'Sales') {
            setCurrentView('Sales');
        } else if (activeOpenTicket) {
            setActiveOpenTicket(null);
            setCart([]);
            setSelectedCustomer(null);
            setTicketName('');
            setSelectedTable(null);
        } else if (searchQuery) {
            setSearchQuery('');
        } else if (selectedCategory !== 'All') {
            setSelectedCategory('All');
        } else if (window.history.length > 1) {
            window.history.back();
        }
    };

    return (
        <PullToRefresh onRefresh={async () => { await fetchOpenTicketsData(); window.location.reload(); }}>
            <div className="flex h-screen glass-bg text-gray-200 overflow-hidden font-sans select-none relative">

            {loadErrors.length > 0 && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[120] max-w-[90vw] rounded-xl border border-red-400/40 bg-red-950/95 px-4 py-3 shadow-2xl flex items-center gap-4">
                    <span className="text-sm text-red-100">
                        Some POS data failed to load ({loadErrors.join(', ')}). Affected features are temporarily unavailable.
                    </span>
                    <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="shrink-0 rounded-lg bg-red-400 px-3 py-1.5 text-sm font-bold text-red-950 hover:bg-red-300"
                    >
                        Retry
                    </button>
                </div>
            )}
            
            {/* Dark overlay for sidebar */}
            {isSidebarOpen && (
                <div 
                    className="absolute inset-0 bg-black/60 backdrop-blur-sm z-40 transition-opacity duration-300" 
                    onClick={() => setIsSidebarOpen(false)}
                />
            )}

            {/* Sidebar Drawer */}
            <div className={`absolute top-0 left-0 h-full w-80 glass-panel !rounded-none z-50 transform transition-transform duration-300 ease-in-out flex flex-col !border-y-0 !border-l-0 border-r border-white/10 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}>
                <div className="flex flex-col h-full bg-[#1e1e1e]">
                    <div className="h-16 px-6 border-b border-white/10 flex items-center gap-4 shrink-0 bg-charcoal/40">
                        <div className="h-8 w-8 rounded-full overflow-hidden border border-white/10 bg-black flex items-center justify-center">
                            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Silingan" className="h-full w-full object-cover" />
                        </div>
                        <div>
                            <h1 className="text-butterscotch font-black text-xl leading-tight tracking-wide">SILINGAN</h1>
                            <span className="text-gray-400 text-xs tracking-widest uppercase mt-0.5">GASTRO POS</span>
                        </div>
                    </div>
                    <div className="flex-1 py-4 flex flex-col gap-1 bg-charcoal-dark/20">
                        {['Sales', 'Receipts', 'Tables', 'Shift', 'Items', 'Settings', 'Back Office'].map(item => (
                            <button 
                                key={item} 
                                onClick={() => {
                                    if (item === 'Tables') {
                                        fetchOpenTicketsData();
                                        setIsTableSelectorModalOpen(true);
                                    } else if (item === 'Sales' || item === 'Shift' || item === 'Receipts' || item === 'Items') {
                                        setCurrentView(item);
                                    } else if (item === 'Settings') {
                                        setCurrentView('Settings');
                                    } else if (item === 'Back Office') {
                                        window.open(`${window.location.protocol}//${window.location.hostname}:5174/admin`, '_blank');
                                    }
                                    setIsSidebarOpen(false);
                                }}
                                className={`w-full text-left px-6 py-4 font-medium transition-colors ${
                                    currentView === item 
                                    ? 'bg-white/10 text-butterscotch border-l-4 border-butterscotch' 
                                    : 'text-gray-300 hover:bg-white/5 hover:text-white border-l-4 border-transparent'
                                }`}
                            >
                                {item}
                            </button>
                        ))}
                    </div>
                    <div className="p-4 border-t border-white/10 bg-charcoal/40 flex flex-col gap-3">
                        <div className="text-sm text-gray-400 text-center">
                            Cashier: <span className="text-white font-medium">{cashier?.name || cashier?.username}</span>
                        </div>
                        <button 
                            onClick={logout}
                            className="w-full flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-red-500/10 text-red-400 hover:bg-red-500 hover:text-white transition-colors text-sm font-bold border border-red-500/20"
                        >
                            <LogOut size={16} /> Logout
                        </button>
                    </div>
                </div>
            </div>

            {currentView === 'Shift' ? (
                <ShiftManagement 
                    onMenuClick={() => setIsSidebarOpen(true)}
                    isShiftOpen={isShiftOpen}
                    setIsShiftOpen={setIsShiftOpen}
                    currentShift={currentShift}
                    setCurrentShift={setCurrentShift}
                    setCurrentView={setCurrentView}
                />
            ) : currentView === 'Settings' ? (
                <POSSettings 
                    onMenuClick={() => setIsSidebarOpen(true)}
                    onBack={() => setCurrentView('Sales')}
                />
            ) : currentView === 'Receipts' ? (
                <PosReceiptsView 
                    cashier={cashier}
                    currentShift={currentShift}
                    onBack={() => setCurrentView('Sales')}
                    onMenuClick={() => setIsSidebarOpen(true)}
                />
            ) : currentView === 'Items' ? (
                <PosItemsView 
                    cashier={cashier}
                    onBack={() => setCurrentView('Sales')}
                    onMenuClick={() => setIsSidebarOpen(true)}
                />
            ) : (
                <>
                    {/* LEFT AREA: full width on mobile, 65% width on desktop */}
                    <div className="flex-1 flex flex-col border-r border-white/10 w-full min-w-0">
                
                {/* Left Header */}
                <header className="h-14 sm:h-16 px-2 sm:px-4 glass-panel flex items-center justify-between !border-0 !border-b !border-white/10 !shadow-none !rounded-none gap-1 sm:gap-2">
                    <div className="flex items-center gap-1 sm:gap-2.5 min-w-0 flex-1">
                        <button 
                            onClick={handleSalesBack}
                            className="p-1.5 sm:p-2 -ml-1 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/10 shrink-0 cursor-pointer"
                            title="Back"
                        >
                            <ArrowLeft size={19} />
                        </button>
                        <button 
                            onClick={() => setIsSidebarOpen(true)}
                            className="p-1.5 sm:p-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-white/10 shrink-0 cursor-pointer"
                            title="Main Menu"
                        >
                            <Menu size={20} />
                        </button>
                        
                        <div className="hidden sm:block h-6 sm:h-8 w-px bg-white/10 mx-0.5 shrink-0"></div>
                        <div className="hidden xs:flex h-7 w-7 sm:h-8 sm:w-8 rounded-full overflow-hidden border border-white/10 shrink-0 bg-black items-center justify-center">
                            <img src={`${import.meta.env.BASE_URL}logo.png`} alt="Silingan" className="h-full w-full object-cover" />
                        </div>
                        <div className="hidden sm:block h-6 sm:h-8 w-px bg-white/10 mx-0.5 shrink-0"></div>
                        
                        {cashier?.activeBranch && (
                            <span className="text-[10px] sm:text-xs font-bold bg-[#1e1e1e] px-2 sm:px-3 py-1 sm:py-1.5 rounded-full text-butterscotch border border-white/5 tracking-wider uppercase shrink min-w-0 max-w-[100px] sm:max-w-none truncate flex items-center gap-1">
                                <span className="truncate">{cashier.activeBranch.name}</span>
                                {deviceInfo && (
                                    <span className="hidden md:inline text-white truncate font-normal">• {deviceInfo.name}</span>
                                )}
                            </span>
                        )}
                        
                        {activePageId === null ? (
                            <button className="hidden sm:flex items-center gap-1 text-sm sm:text-base font-medium text-white hover:text-butterscotch transition-colors truncate">
                                <span className="truncate">All items</span> <ChevronDown size={14} className="text-gray-400 shrink-0" />
                            </button>
                        ) : (
                            <span className="hidden sm:inline text-sm sm:text-base font-medium text-white tracking-wide truncate max-w-[120px]">
                                {posPages.find(p => p.id === activePageId)?.name || 'Custom Page'}
                            </span>
                        )}
                    </div>
                    
                    <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                        {/* Live Online / Offline Sync Badge */}
                        <div className="flex items-center">
                            {isOnline ? (
                                <button
                                    onClick={async () => {
                                        if (offlinePendingCount > 0) {
                                            setIsSyncingOffline(true);
                                            try {
                                                const res = await syncOfflineOrders();
                                                showToast(`Synced ${res.synced} offline order(s)`);
                                                fetchOpenTicketsData();
                                            } finally {
                                                setIsSyncingOffline(false);
                                                refreshOfflineCount();
                                            }
                                        }
                                    }}
                                    className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border transition-all ${
                                        offlinePendingCount > 0 
                                            ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 hover:bg-amber-500/30 cursor-pointer animate-pulse'
                                            : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 cursor-default'
                                    }`}
                                    title={offlinePendingCount > 0 ? 'Click to sync pending orders' : 'POS Connected to Server'}
                                >
                                    <Wifi size={13} className={isSyncingOffline ? 'animate-spin' : ''} />
                                    <span className="hidden sm:inline">{isSyncingOffline ? 'Syncing...' : (offlinePendingCount > 0 ? `${offlinePendingCount} Queued` : 'Online')}</span>
                                    {offlinePendingCount > 0 && <span className="sm:hidden font-bold">{offlinePendingCount}</span>}
                                </button>
                            ) : (
                                <div 
                                    className="flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase bg-rose-500/20 border border-rose-500/40 text-rose-300 shadow-sm"
                                    title="Operating offline."
                                >
                                    <WifiOff size={13} />
                                    <span className="hidden sm:inline">Offline {offlinePendingCount > 0 ? `(${offlinePendingCount})` : ''}</span>
                                </div>
                            )}
                        </div>

                        <button 
                            onClick={() => { setActivePageId(null); setSetupMode(false); }}
                            className={`p-1.5 sm:p-2 transition-colors rounded-lg ${activePageId === null ? 'text-butterscotch bg-white/10' : 'text-gray-400 hover:text-white hover:bg-charcoal-light/50'}`}
                            title="All Items Grid"
                        >
                            <LayoutGrid size={18} />
                        </button>
                        <button
                            onClick={() => {
                                const q = window.prompt('Search menu items:', searchQuery || '');
                                if (q !== null) setSearchQuery(q);
                            }}
                            className="p-1.5 sm:p-2 text-gray-400 hover:text-white transition-colors rounded-full hover:bg-charcoal-light/50"
                            title="Search items"
                        >
                            <Search size={18} />
                        </button>
                    </div>
                </header>

                {/* Left Body (Grid or Shift Closed State) */}
                <div className="flex-1 bg-transparent flex items-center justify-center relative">
                    {!isShiftOpen ? (
                        <div className="flex flex-col items-center justify-center gap-4 text-center fade-in">
                            <div className="w-24 h-24 rounded-full border-[6px] border-gray-500 flex items-center justify-center text-gray-500 mb-2">
                                <Clock size={48} strokeWidth={2.5} />
                            </div>
                            <h2 className="text-xl text-gray-300">Shift is closed</h2>
                            <p className="text-gray-500 text-sm mb-4">Open a shift to perform sales</p>
                            <button 
                                onClick={() => setCurrentView('Shift')}
                                className="bg-butterscotch hover:bg-butterscotch/90 text-charcoal-dark font-bold px-8 py-3 rounded uppercase tracking-wider text-sm transition-colors shadow-lg"
                            >
                                Open Shift
                            </button>
                        </div>
                    ) : (
                        <div className="absolute inset-0">
                            <ItemsGrid 
                                homeLayout={posHomeLayout}
                                branchId={cashier?.activeBranch?.id || null}
                                refreshKey={catalogRefreshKey}
                                onProductsLoaded={setCatalogProducts}
                                addToCart={addToCart} 
                                applyDiscount={applyDiscount}
                                setupMode={setupMode}
                                activePage={activePageId ? posPages.find(p => p.id === activePageId) : null}
                                onSlotClick={(index) => {
                                    if (!activePageId) return;
                                    setActiveGridSlot({ pageId: activePageId, index });
                                    setIsAddItemModalOpen(true);
                                }}
                                onLongPress={() => setSetupMode(!setupMode)}
                                onMoveSlot={handleMoveSlot}
                            />
                        </div>
                    )}
                </div>

                {/* Left Footer - Pages Navigation */}
                <footer className="h-12 bg-charcoal-dark flex items-center px-4 !border-0 !border-t !border-white/10 overflow-x-auto custom-scrollbar no-scrollbar gap-2 shrink-0 mb-14 md:mb-0">
                    {posPages.map((page, index) => (
                        <div key={page.id} className="relative h-full flex items-center shrink-0 group">
                            <button 
                                onClick={() => setActivePageId(page.id)}
                                className={`px-4 h-full flex items-center gap-2 text-xs font-medium tracking-widest uppercase border-b-2 transition-colors ${activePageId === page.id ? 'border-butterscotch text-butterscotch' : 'border-transparent text-gray-500 hover:text-white'}`}
                            >
                                {page.name}
                            </button>
                            <button 
                                onClick={(e) => { 
                                    e.stopPropagation(); 
                                    if (isPageContextOpen === page.id) {
                                        setIsPageContextOpen(null);
                                        setContextMenuPos(null);
                                    } else {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        setIsPageContextOpen(page.id);
                                        setContextMenuPos({ x: rect.left, y: rect.top });
                                    }
                                }}
                                className="absolute right-0 top-1/2 -translate-y-1/2 p-1 text-gray-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity"
                            >
                                <MoreVertical size={14} />
                            </button>
                            
                        </div>
                    ))}
                    <button 
                        onClick={handleAddPage}
                        className="px-4 h-full flex items-center text-xs font-medium tracking-widest uppercase text-gray-500 hover:text-white shrink-0 border-b-2 border-transparent gap-1"
                    >
                        <Plus size={14} /> Add Page
                    </button>
                    
                    <div className="flex-1"></div>
                    <button 
                        onClick={() => setSetupMode(!setupMode)}
                        className={`text-gray-500 hover:text-white transition-colors p-2 ${setupMode ? 'text-butterscotch' : ''}`}
                        title="Toggle Setup Mode"
                    >
                        <Grid size={18} />
                    </button>
                </footer>

                {/* Global Context Menu */}
                {isPageContextOpen && contextMenuPos && (
                    <div 
                        className="fixed w-40 bg-[#2a2a2a] border border-white/10 rounded shadow-2xl py-1 z-[100]"
                        style={{ left: contextMenuPos.x, bottom: window.innerHeight - contextMenuPos.y + 8 }}
                    >
                        {posPages.findIndex(p => p.id === isPageContextOpen) > 0 && (
                            <button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleMovePage(posPages.findIndex(p => p.id === isPageContextOpen), 'left');
                                }}
                                className="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                            >
                                <ArrowLeft size={14} /> Move Left
                            </button>
                        )}
                        {posPages.findIndex(p => p.id === isPageContextOpen) < posPages.length - 1 && (
                            <button 
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleMovePage(posPages.findIndex(p => p.id === isPageContextOpen), 'right');
                                }}
                                className="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                            >
                                <ArrowRight size={14} /> Move Right
                            </button>
                        )}
                        <button 
                            onClick={(e) => {
                                e.stopPropagation();
                                const page = posPages.find(p => p.id === isPageContextOpen);
                                const newName = prompt('Enter new page name:', page.name);
                                if (newName) {
                                    fetch(`/api/pos_pages/${page.id}`, {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ name: newName, sort_order: page.sort_order })
                                    }).then(() => {
                                        setPosPages(posPages.map(p => p.id === page.id ? { ...p, name: newName } : p));
                                        setIsPageContextOpen(null);
                                    });
                                }
                            }}
                            className="w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-white/10 hover:text-white flex items-center gap-2"
                        >
                            <Edit3 size={14} /> Rename
                        </button>
                        <button 
                            onClick={(e) => {
                                e.stopPropagation();
                                handleDeletePage(isPageContextOpen);
                            }}
                            className="w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-red-500/20 hover:text-red-300 flex items-center gap-2"
                        >
                            <Trash2 size={14} /> Delete
                        </button>
                    </div>
                )}
            </div>

                {/* Mobile Floating Cart Summary Bar */}
                {!setupMode && (
                    <div className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#1e1e1e] border-t border-white/10 px-4 py-2.5 flex items-center justify-between shadow-2xl backdrop-blur-md">
                        <button 
                            onClick={() => setIsMobileCartOpen(true)}
                            className="flex items-center gap-3 text-left focus:outline-none"
                        >
                            <div className="relative p-2.5 bg-white/10 rounded-full text-butterscotch">
                                <ShoppingCart size={20} />
                                {cart.length > 0 && (
                                    <span className="absolute -top-1 -right-1 bg-butterscotch text-black font-extrabold text-[10px] w-5 h-5 rounded-full flex items-center justify-center border-2 border-[#1e1e1e]">
                                        {cart.reduce((s, i) => s + i.quantity, 0)}
                                    </span>
                                )}
                            </div>
                            <div>
                                <div className="text-xs text-gray-400 font-medium">
                                    {cart.length === 0 ? 'Cart Empty' : `${cart.reduce((s, i) => s + i.quantity, 0)} item(s)`}
                                </div>
                                <div className="text-base font-bold text-white leading-tight">
                                    ₱{total.toFixed(2)}
                                </div>
                            </div>
                        </button>

                        <div className="flex items-center gap-2">
                            {cart.length === 0 ? (
                                <button 
                                    onClick={() => {
                                        fetchOpenTicketsData();
                                        setIsOpenTicketsModalOpen(true);
                                    }}
                                    className="px-3.5 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs tracking-wider uppercase rounded flex items-center gap-1.5 transition-all"
                                >
                                    Tickets
                                </button>
                            ) : (
                                <button 
                                    onClick={() => {
                                        handleSaveClick();
                                    }}
                                    className="px-3 py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs tracking-wider uppercase rounded transition-all"
                                >
                                    Save
                                </button>
                            )}

                            <button 
                                disabled={cart.length === 0 || isProcessingCheckout}
                                onClick={() => setIsCheckoutModalOpen(true)}
                                className="px-4 py-2.5 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold text-xs tracking-wider uppercase rounded flex items-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md"
                            >
                                Charge
                            </button>

                            <button 
                                onClick={() => setIsMobileCartOpen(true)}
                                className="p-2.5 text-gray-400 hover:text-white bg-white/5 rounded transition-colors"
                                title="View Ticket"
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>
                    </div>
                )}

                {/* Mobile Cart Sheet / Modal */}
                {isMobileCartOpen && !setupMode && (
                    <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/80 backdrop-blur-sm animate-fade-in">
                        <div 
                            className="absolute inset-0"
                            onClick={() => setIsMobileCartOpen(false)}
                        />
                        <div className="relative w-full max-h-[90vh] bg-[#1e1e1e] border-t border-white/10 rounded-t-2xl flex flex-col z-10 shadow-2xl overflow-hidden animate-slide-up">
                            {/* Drawer Header */}
                            <div className="h-14 flex items-center justify-between px-4 border-b border-white/10 bg-[#2a2a2a] shrink-0">
                                <div className={`flex items-center gap-2 ${activeOpenTicket ? 'text-white' : 'text-butterscotch'}`}>
                                    <ShoppingCart size={18} />
                                    <span className="font-semibold tracking-wide truncate max-w-[200px]">
                                        {activeOpenTicket ? (activeOpenTicket.ticket_name || `Order #${activeOpenTicket.id}`) : getNextTicketName()}
                                    </span>
                                </div>
                                <div className="flex items-center gap-2">
                                    <div className="relative dropdown-container">
                                        <button 
                                            onClick={() => setIsTicketDropdownOpen(!isTicketDropdownOpen)} 
                                            className="text-gray-400 hover:text-white transition-colors p-2"
                                        >
                                            <MoreVertical size={18} />
                                        </button>
                                        {isTicketDropdownOpen && (
                                            <div className="absolute right-0 top-full mt-2 w-52 bg-[#333333] border border-[#444] rounded shadow-2xl z-50 py-1">
                                                <button onClick={() => { setIsTicketDropdownOpen(false); setIsConfirmClearOpen(true); }} className="w-full text-left px-4 py-3 hover:bg-white/5 text-gray-300 flex items-center gap-4 transition-colors"><Trash2 size={16}/> Clear {activeOpenTicket ? 'ticket' : 'order'}</button>
                                                
                                                <button 
                                                    disabled={!activeOpenTicket}
                                                    onClick={() => { if(!activeOpenTicket) return; setIsTicketDropdownOpen(false); setEditTicketName(activeOpenTicket.ticket_name || ''); setIsEditTicketOpen(true); }}
                                                    className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${!activeOpenTicket ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                                ><Edit3 size={16}/> Edit ticket</button>
                                                
                                                <button 
                                                    disabled={!activeOpenTicket && cart.length === 0}
                                                    onClick={() => { if(!activeOpenTicket && cart.length === 0) return; setIsTicketDropdownOpen(false); setIsSplitTicketModalOpen(true); }} 
                                                    className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${(!activeOpenTicket && cart.length === 0) ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                                ><Split size={16}/> Split ticket</button>
                                                
                                                <button 
                                                    onClick={() => { setIsTicketDropdownOpen(false); handleManualSync(); }} 
                                                    className="w-full text-left px-4 py-3 flex items-center gap-4 transition-colors text-gray-300 hover:bg-white/5"
                                                ><RefreshCw size={16}/> Sync</button>
                                            </div>
                                        )}
                                    </div>
                                    <button 
                                        onClick={() => setIsMobileCartOpen(false)}
                                        className="p-2 text-gray-400 hover:text-white rounded-full hover:bg-white/10"
                                    >
                                        <X size={20} />
                                    </button>
                                </div>
                            </div>

                            {/* Customer Selection */}
                            <div className="relative border-b border-white/5 shrink-0">
                                <button 
                                    onClick={() => setIsCustomerModalOpen(true)}
                                    className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 transition-colors text-sm text-gray-300"
                                >
                                    <span className="flex items-center gap-2">
                                        <UserCircle size={16} className={cartCustomer ? "text-butterscotch" : "text-gray-500"} />
                                        <span className={cartCustomer ? "text-butterscotch font-medium tracking-wide uppercase text-xs" : "text-gray-500 font-medium uppercase tracking-wide text-xs"}>
                                            {cartCustomer ? cartCustomer.name : "Add Customer"}
                                        </span>
                                    </span>
                                    <ChevronRight size={16} className="text-gray-500" />
                                </button>
                            </div>

                            {/* Dining Option Selector */}
                            <div className="relative border-b border-white/5 shrink-0">
                                <button 
                                    onClick={() => setIsDiningDropdownOpen(!isDiningDropdownOpen)}
                                    className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 transition-colors text-sm text-gray-300"
                                >
                                    <span className="flex items-center gap-2">
                                        <span className={selectedDiningOption ? "text-butterscotch font-medium tracking-wide uppercase text-xs" : "text-gray-500"}>
                                            {selectedDiningOption ? selectedDiningOption.name : "Select Dining Option"}
                                        </span>
                                    </span>
                                    <ChevronDown size={16} className={`transition-transform ${isDiningDropdownOpen ? 'rotate-180' : ''}`} />
                                </button>
                                
                                {isDiningDropdownOpen && (
                                    <div className="absolute top-full left-0 right-0 bg-[#2a2a2a] border border-white/10 shadow-xl z-30">
                                        {diningOptions.length === 0 ? (
                                            <div className="p-3 text-sm text-gray-500 text-center">No options available</div>
                                        ) : (
                                            diningOptions.map(option => (
                                                <button
                                                    key={option.id}
                                                    onClick={() => {
                                                        setSelectedDiningOption(option);
                                                        setIsDiningDropdownOpen(false);
                                                    }}
                                                    className={`w-full text-left px-4 py-3 text-sm transition-colors ${selectedDiningOption?.id === option.id ? 'bg-butterscotch/20 text-butterscotch font-medium uppercase tracking-wide text-xs' : 'text-gray-400 hover:bg-white/10 hover:text-white uppercase tracking-wide text-xs'}`}
                                                >
                                                    {option.name}
                                                </button>
                                            ))
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Cart Items List */}
                            <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2 min-h-[160px] max-h-[45vh]">
                                {cart.length === 0 ? (
                                    <div className="py-12 flex flex-col items-center justify-center text-gray-500 gap-3">
                                        <ShoppingCart size={32} className="opacity-20" />
                                        <p className="text-sm">Cart is empty</p>
                                    </div>
                                ) : (
                                    cart.map(item => (
                                        <SwipeableCartItem
                                            key={item.cartItemId || item.id}
                                            item={item}
                                            onEdit={() => handleEditCartItem(item)}
                                            onRemove={() => removeFromCart(item.cartItemId || item.id)}
                                        />
                                    ))
                                )}
                            </div>

                            {/* Cart Footer */}
                            <div className="bg-black/60 p-4 border-t border-white/5 space-y-2 shrink-0">
                                <div className="flex justify-between text-gray-400 text-xs">
                                    <span>Subtotal</span>
                                    <span>₱{subtotal.toFixed(2)}</span>
                                </div>
                                <div className="flex justify-between text-gray-400 text-xs">
                                    <span>Tax {taxes.some(t => t.calculation_type === 'included') ? '(Included)' : ''}</span>
                                    <span>₱{displayTax.toFixed(2)}</span>
                                </div>
                                {activeDiscount && (
                                    <div className="flex justify-between text-red-400 text-xs">
                                        <div className="flex items-center gap-2">
                                            <span>Discount ({activeDiscount.name})</span>
                                            <button onClick={() => setActiveDiscount(null)} className="text-gray-500 hover:text-red-300">
                                                <X size={12} />
                                            </button>
                                        </div>
                                        <span>-₱{discountAmount.toFixed(2)}</span>
                                    </div>
                                )}
                                <div className="flex justify-between text-white text-lg font-bold py-1.5 border-t border-white/10">
                                    <span>Total</span>
                                    <span className="text-butterscotch">₱{total.toFixed(2)}</span>
                                </div>
                                
                                <div className="flex gap-2 pt-1">
                                    {cart.length === 0 ? (
                                        <button 
                                            disabled={isProcessingCheckout}
                                            onClick={() => {
                                                setIsMobileCartOpen(false);
                                                fetchOpenTicketsData();
                                                setIsOpenTicketsModalOpen(true);
                                            }}
                                            className="flex-1 h-12 bg-white/10 hover:bg-white/20 text-white font-bold text-xs tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            Open Tickets
                                        </button>
                                    ) : (
                                        <button 
                                            disabled={isProcessingCheckout}
                                            onClick={() => {
                                                setIsMobileCartOpen(false);
                                                handleSaveClick();
                                            }}
                                            className="flex-1 h-12 bg-white/10 hover:bg-white/20 text-white font-bold text-xs tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            Save
                                        </button>
                                    )}
                                    <button 
                                        disabled={cart.length === 0 || isProcessingCheckout}
                                        onClick={() => {
                                            setIsMobileCartOpen(false);
                                            setIsCheckoutModalOpen(true);
                                        }}
                                        className="flex-1 h-12 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold text-xs tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-lg"
                                    >
                                        Charge
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* Desktop Right Sidebar (Hidden on mobile < md) */}
                {!setupMode ? (
                    <div className="hidden md:flex md:w-[380px] bg-black/40 flex-col relative z-20 shrink-0">
                        {/* Cart Header */}
                        <div className="h-14 flex items-center justify-between px-4 border-b border-white/5 bg-[#2a2a2a]">
                            <div className={`flex items-center gap-2 ${activeOpenTicket ? 'text-white' : 'text-butterscotch'}`}>
                                {!activeOpenTicket && <ShoppingCart size={18} />}
                                <span className="font-semibold tracking-wide truncate max-w-[150px]">
                                    {activeOpenTicket ? (activeOpenTicket.ticket_name || `Order #${activeOpenTicket.id}`) : getNextTicketName()}
                                </span>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="relative dropdown-container">
                                    <button 
                                        onClick={() => setIsTicketDropdownOpen(!isTicketDropdownOpen)} 
                                        className="text-gray-400 hover:text-white transition-colors p-1"
                                    >
                                        <MoreVertical size={18} />
                                    </button>
                                    {isTicketDropdownOpen && (
                                        <div className="absolute right-0 top-full mt-2 w-52 bg-[#333333] border border-[#444] rounded shadow-2xl z-50 py-1">
                                            <button onClick={() => { setIsTicketDropdownOpen(false); setIsConfirmClearOpen(true); }} className="w-full text-left px-4 py-3 hover:bg-white/5 text-gray-300 flex items-center gap-4 transition-colors"><Trash2 size={16}/> Clear {activeOpenTicket ? 'ticket' : 'order'}</button>
                                            
                                            <button 
                                                disabled={!activeOpenTicket}
                                                onClick={() => { if(!activeOpenTicket) return; setIsTicketDropdownOpen(false); setEditTicketName(activeOpenTicket.ticket_name || ''); setIsEditTicketOpen(true); }}
                                                className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${!activeOpenTicket ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                            ><Edit3 size={16}/> Edit ticket</button>
                                            
                                            <button 
                                                disabled={!activeOpenTicket}
                                                onClick={async () => { 
                                                    if(!activeOpenTicket) return; 
                                                    setIsTicketDropdownOpen(false);
                                                    setSelectedTicketIds([activeOpenTicket.id]); 
                                                    try {
                                                        const res = await fetch('/api/employees');
                                                        setEmployeesList(await readJsonArray(res, 'Employees'));
                                                    } catch (error) {
                                                        console.error('Failed to fetch employees:', error);
                                                        showToast('Unable to load employees');
                                                    }
                                                    setIsAssignModalOpen(true); 
                                                }} 
                                                className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${!activeOpenTicket ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                            ><UserPlus size={16}/> Assign ticket</button>
                                            
                                            <button 
                                                disabled={!activeOpenTicket && cart.length === 0}
                                                onClick={() => { if(!activeOpenTicket && cart.length === 0) return; setIsTicketDropdownOpen(false); setIsSplitTicketModalOpen(true); }} 
                                                className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${(!activeOpenTicket && cart.length === 0) ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                            ><Split size={16}/> Split ticket</button>
                                            
                                            <button 
                                                disabled={cart.length === 0 && !activeOpenTicket}
                                                onClick={async () => { 
                                                    if(cart.length === 0 && !activeOpenTicket) return; 
                                                    setIsTicketDropdownOpen(false); 
                                                    
                                                    // If unsaved, save first
                                                    let ticketId = activeOpenTicket?.id;
                                                    if (!ticketId && cart.length > 0) {
                                                        try {
                                                            const res = await fetch('/api/orders/create', {
                                                                method: 'POST',
                                                                headers: { 'Content-Type': 'application/json' },
                                                                body: JSON.stringify({
                                                                    user_id: cashier.id,
                                                                    shift_id: currentShift?.id || null,
                                                                    dining_option_id: selectedDiningOption?.id || null,
                                                                    ticket_name: getNextTicketName(),
                                                                    items: cart,
                                                                    total_amount: total,
                                                                    status: 'open',
                                                                    discount_id: activeDiscount ? activeDiscount.id : null,
                                                                    discount_name: activeDiscount?.name || null,
                                                                    discount_amount: discountAmount,
                                                                    branch_id: cashier?.activeBranch?.id || null,
                                                                    pos_device_id: localStorage.getItem('pos_device_id') || null
                                                                })
                                                            });
                                                            const data = await res.json();
                                                            if (data.success) {
                                                                ticketId = data.orderId;
                                                                await fetchOpenTicketsData();
                                                            } else { showToast('Failed to save ticket first'); return; }
                                                        } catch(e) { showToast('Error saving ticket'); return; }
                                                    }

                                                    setSelectedTicketIds([ticketId]); 
                                                    setIsMoveModalOpen(true); 
                                                }} 
                                                className={`w-full text-left px-4 py-3 flex items-center gap-4 transition-colors ${(cart.length === 0 && !activeOpenTicket) ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300 hover:bg-white/5'}`}
                                            ><ArrowRightLeft size={16}/> Move ticket</button>
                                            
                                            <button 
                                                onClick={() => { setIsTicketDropdownOpen(false); handleManualSync(); }} 
                                                className="w-full text-left px-4 py-3 flex items-center gap-4 transition-colors text-gray-300 hover:bg-white/5"
                                            ><RefreshCw size={16}/> Sync</button>
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                        
                        {/* Customer Selection */}
                        <div className="relative border-b border-white/5">
                            <button 
                                onClick={() => setIsCustomerModalOpen(true)}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 transition-colors text-sm text-gray-300"
                            >
                                <span className="flex items-center gap-2">
                                    <UserCircle size={16} className={cartCustomer ? "text-butterscotch" : "text-gray-500"} />
                                    <span className={cartCustomer ? "text-butterscotch font-medium tracking-wide uppercase text-xs" : "text-gray-500 font-medium uppercase tracking-wide text-xs"}>
                                        {cartCustomer ? cartCustomer.name : "Add Customer"}
                                    </span>
                                </span>
                                <ChevronRight size={16} className="text-gray-500" />
                            </button>
                        </div>

                        {/* Dining Option Selector */}
                        <div className="relative border-b border-white/5">
                            <button 
                                onClick={() => setIsDiningDropdownOpen(!isDiningDropdownOpen)}
                                className="w-full flex items-center justify-between px-4 py-3 bg-white/5 hover:bg-white/10 transition-colors text-sm text-gray-300"
                            >
                                <span className="flex items-center gap-2">
                                    <span className={selectedDiningOption ? "text-butterscotch font-medium tracking-wide uppercase text-xs" : "text-gray-500"}>
                                        {selectedDiningOption ? selectedDiningOption.name : "Select Dining Option"}
                                    </span>
                                </span>
                                <ChevronDown size={16} className={`transition-transform ${isDiningDropdownOpen ? 'rotate-180' : ''}`} />
                            </button>
                            
                            {isDiningDropdownOpen && (
                                <div className="absolute top-full left-0 right-0 bg-charcoal border border-white/10 shadow-xl z-30">
                                    {diningOptions.length === 0 ? (
                                        <div className="p-3 text-sm text-gray-500 text-center">No options available</div>
                                    ) : (
                                        diningOptions.map(option => (
                                            <button
                                                key={option.id}
                                                onClick={() => {
                                                    setSelectedDiningOption(option);
                                                    setIsDiningDropdownOpen(false);
                                                }}
                                                className={`w-full text-left px-4 py-3 text-sm transition-colors ${selectedDiningOption?.id === option.id ? 'bg-butterscotch/20 text-butterscotch font-medium uppercase tracking-wide text-xs' : 'text-gray-400 hover:bg-white/10 hover:text-white uppercase tracking-wide text-xs'}`}
                                            >
                                                {option.name}
                                            </button>
                                        ))
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Cart Items List */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar p-3 space-y-2">
                            {cart.length === 0 ? (
                                <div className="h-full flex flex-col items-center justify-center text-gray-500 gap-3">
                                    <ShoppingCart size={32} className="opacity-20" />
                                    <p>Cart is empty</p>
                                </div>
                            ) : (
                                cart.map(item => (
                                    <SwipeableCartItem
                                        key={item.cartItemId || item.id}
                                        item={item}
                                        onEdit={() => handleEditCartItem(item)}
                                        onRemove={() => removeFromCart(item.cartItemId || item.id)}
                                    />
                                ))
                            )}
                        </div>

                        {/* Cart Footer */}
                        <div className="bg-black/60 p-4 border-t border-white/5 space-y-3">
                            <div className="flex justify-between text-gray-400 text-sm">
                                <span>Subtotal</span>
                                <span>₱{subtotal.toFixed(2)}</span>
                            </div>
                            <div className="flex justify-between text-gray-400 text-sm">
                                <span>Tax {taxes.some(t => t.calculation_type === 'included') ? '(Included)' : ''}</span>
                                <span>₱{displayTax.toFixed(2)}</span>
                            </div>
                            {activeDiscount && (
                                <div className="flex justify-between text-red-400 text-sm">
                                    <div className="flex items-center gap-2">
                                        <span>Discount ({activeDiscount.name})</span>
                                        <button onClick={() => setActiveDiscount(null)} className="text-gray-500 hover:text-red-300">
                                            <X size={14} />
                                        </button>
                                    </div>
                                    <span>-₱{discountAmount.toFixed(2)}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-white text-xl font-bold py-2 border-t border-white/10">
                                <span>Total</span>
                                <span>₱{total.toFixed(2)}</span>
                            </div>
                            
                            <div className="flex gap-2 mt-2">
                                {cart.length === 0 ? (
                                    <button 
                                        disabled={isProcessingCheckout}
                                        onClick={() => {
                                            fetchOpenTicketsData();
                                            setIsOpenTicketsModalOpen(true);
                                        }}
                                        className="flex-1 h-14 bg-white/10 hover:bg-white/20 text-white font-bold tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Open Tickets
                                    </button>
                                ) : (
                                    <button 
                                        disabled={isProcessingCheckout}
                                        onClick={() => {
                                            handleSaveClick();
                                        }}
                                        className="flex-1 h-14 bg-white/10 hover:bg-white/20 text-white font-bold tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        Save
                                    </button>
                                )}
                                <button 
                                    disabled={cart.length === 0 || isProcessingCheckout}
                                    onClick={() => setIsCheckoutModalOpen(true)}
                                    className="flex-1 h-14 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold tracking-widest uppercase rounded flex items-center justify-center transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    Charge
                                </button>
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="hidden md:flex md:w-[380px] bg-transparent border-l border-white/10 flex-col relative z-20 shrink-0">
                        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-gray-400">
                            <div className="w-24 h-24 rounded-full border-4 border-dashed border-gray-600 flex items-center justify-center mb-6">
                                <Grid size={48} className="text-gray-500" />
                            </div>
                            <h3 className="text-xl text-white font-bold mb-2">Item layout setup</h3>
                            <p className="text-sm">
                                Add your most used items, categories, and discounts on the pages for fast access.
                            </p>
                        </div>
                        <div className="p-4 border-t border-white/10 bg-black/20">
                            <button 
                                onClick={() => setSetupMode(false)}
                                className="w-full h-14 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold tracking-widest uppercase rounded flex items-center justify-center transition-all shadow-lg"
                            >
                                Done
                            </button>
                        </div>
                    </div>
                )}
                </>
            )}

            {/* Payment / Checkout Modal */}
            <CheckoutModal
                isOpen={isCheckoutModalOpen}
                onClose={() => setIsCheckoutModalOpen(false)}
                total={total}
                cart={cart}
                activeOpenTicket={activeOpenTicket}
                cashier={cashier}
                currentShift={currentShift}
                setCurrentShift={setCurrentShift}
                selectedDiningOption={selectedDiningOption}
                activeDiscount={activeDiscount}
                discountAmount={discountAmount}
                cartCustomer={cartCustomer}
                branchId={cashier?.activeBranch?.id || null}
                onComplete={handleCheckoutComplete}
            />

            {/* Re-save prompt for an already-saved ticket: printing is optional */}
            {savePrintPrompt && activeOpenTicket && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setSavePrintPrompt(false)}>
                    <div className="bg-charcoal-dark border border-white/10 p-6 rounded-lg w-full max-w-sm shadow-2xl" onClick={e => e.stopPropagation()}>
                        <h2 className="text-lg font-bold text-butterscotch mb-1 uppercase tracking-wider">Save Ticket</h2>
                        <p className="text-gray-400 text-sm mb-5">Update “{activeOpenTicket.ticket_name || `Order #${activeOpenTicket.id}`}”. Do you want to print it?</p>
                        <div className="space-y-3">
                            <button
                                disabled={isSaving || isProcessingCheckout}
                                onClick={() => { setSavePrintPrompt(false); handleSaveTicket(activeOpenTicket.ticket_name, activeOpenTicket.table_id || null, activeOpenTicket.pax || 1, true); }}
                                className="w-full bg-butterscotch hover:bg-[#e5aa00] text-black font-bold p-3 rounded transition-colors disabled:opacity-50"
                            >
                                {isSaving ? 'Saving...' : 'Save & Print'}
                            </button>
                            <button
                                disabled={isProcessingCheckout}
                                onClick={() => handleSaveTicket(activeOpenTicket.ticket_name, activeOpenTicket.table_id || null, activeOpenTicket.pax || 1, false)}
                                className="w-full bg-white/10 hover:bg-white/20 text-white font-bold p-3 rounded transition-colors disabled:opacity-50"
                            >
                                Save Only (No Print)
                            </button>
                            <button onClick={() => setSavePrintPrompt(false)} className="w-full text-gray-400 hover:text-white text-sm py-2">Cancel</button>
                        </div>
                    </div>
                </div>
            )}

            {/* Save Ticket Modal */}
            {isSaveTicketModalOpen && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-charcoal-dark border border-white/10 p-6 rounded-lg w-full max-w-md shadow-2xl relative">
                        <button 
                            onClick={() => setIsSaveTicketModalOpen(false)}
                            className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
                        >
                            <X size={24} />
                        </button>
                        
                        <h2 className="text-xl font-bold text-butterscotch mb-6 uppercase tracking-wider">Save Ticket</h2>
                        
                        <div className="space-y-4">
                            <div>
                                <button 
                                    onClick={() => {
                                        setIsSaveTicketModalOpen(false);
                                        fetchOpenTicketsData();
                                        setIsTableSelectorModalOpen(true);
                                    }}
                                    className="w-full bg-charcoal hover:bg-white/5 border border-butterscotch text-butterscotch font-bold p-4 rounded-xl flex justify-center items-center gap-2 transition-colors uppercase tracking-widest shadow-lg"
                                >
                                    Map to Table
                                </button>
                                {activeOpenTicket?.table_id && (
                                    <button 
                                        onClick={() => {
                                            const ticketName = activeOpenTicket.ticket_name;
                                            handleSaveTicket(ticketName, activeOpenTicket.table_id);
                                        }}
                                        className="w-full bg-butterscotch hover:bg-butterscotch-dark text-charcoal font-bold p-4 rounded-xl flex justify-center items-center gap-2 transition-colors uppercase tracking-widest shadow-lg mt-4"
                                    >
                                        Save Changes (Same Table)
                                    </button>
                                )}
                            </div>
                            
                            {openTicketsConfig?.usePredefined && openTicketsConfig.predefinedTickets?.length > 0 && (
                                <div>
                                    <label className="block text-gray-400 text-sm mb-2">Select Predefined</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {openTicketsConfig.predefinedTickets.map((ticket, i) => {
                                            const isUsed = openTicketsList.some(ot => ot.ticket_name === ticket && ot.id !== activeOpenTicket?.id);
                                            return (
                                                <button 
                                                    key={i}
                                                    disabled={isUsed}
                                                    onClick={() => handleSaveTicket(ticket)}
                                                    className={`p-3 rounded text-left font-medium border border-white/5 transition-colors ${
                                                        isUsed 
                                                        ? 'bg-black/10 opacity-30 cursor-not-allowed text-gray-500'
                                                        : 'bg-black/30 hover:bg-butterscotch hover:text-black text-gray-300'
                                                    }`}
                                                >
                                                    {ticket} {isUsed ? '(In Use)' : ''}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-gray-400 text-sm mb-2">Or Custom Name</label>
                                <input 
                                    type="text" 
                                    id="customTicketName"
                                    value={customTicketName}
                                    onChange={(e) => setCustomTicketName(e.target.value)}
                                    className={`w-full bg-black/30 border rounded p-3 text-white focus:outline-none transition-colors ${nameCheck.exists ? 'border-red-500 focus:border-red-500' : 'border-white/10 focus:border-butterscotch'}`}
                                    placeholder="Enter ticket name"
                                    onKeyDown={(e) => {
                                        const v = customTicketName.trim();
                                        if (e.key === 'Enter' && v && !nameCheck.exists && !nameCheck.checking) {
                                            handleSaveTicket(v);
                                        }
                                    }}
                                />
                                {nameCheck.exists && (
                                    <p className="text-red-400 text-xs mt-2">This ticket name is already in use on this POS device. Please choose a different name.</p>
                                )}
                                {!nameCheck.exists && customTicketName.trim() && !nameCheck.checking && (
                                    <p className="text-gray-400 text-xs mt-2">Name is available.</p>
                                )}
                                <button 
                                    disabled={isSaving || !customTicketName.trim() || nameCheck.exists || nameCheck.checking}
                                    onClick={() => {
                                        const val = customTicketName.trim();
                                        if (val && !nameCheck.exists) handleSaveTicket(val);
                                    }}
                                    className="w-full mt-3 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold p-3 rounded transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                >
                                    {isSaving ? 'Saving...' : 'Save as Custom'}
                                </button>
                            </div>

                        </div>
                    </div>
                </div>
            )}

            {/* Manager PIN & Reason Void Modal */}
            {voidAuthModal.open && (
                <div className="absolute inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-charcoal-dark border border-white/10 p-6 rounded-lg w-full max-w-sm shadow-2xl space-y-4">
                        <h3 className="text-lg font-bold text-rose-400 uppercase tracking-wider">Authorize Void / Delete</h3>
                        {voidAuthModal.error && (
                            <div className="p-2.5 rounded bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs">
                                {voidAuthModal.error}
                            </div>
                        )}
                        <div>
                            <label className="text-xs text-gray-400 block mb-1">Void Reason</label>
                            <input
                                type="text"
                                value={voidAuthModal.reason}
                                onChange={(e) => setVoidAuthModal(prev => ({ ...prev, reason: e.target.value }))}
                                placeholder="e.g. Customer cancelled"
                                className="w-full bg-black/40 border border-white/15 rounded px-3 py-2 text-sm text-white outline-none focus:border-butterscotch"
                            />
                        </div>
                        <div>
                            <label className="text-xs text-gray-400 block mb-1">Manager PIN</label>
                            <input
                                type="password"
                                inputMode="numeric"
                                value={voidAuthModal.manager_pin}
                                onChange={(e) => setVoidAuthModal(prev => ({ ...prev, manager_pin: e.target.value }))}
                                placeholder="Enter Manager PIN"
                                className="w-full bg-black/40 border border-white/15 rounded px-3 py-2 text-sm text-white outline-none focus:border-butterscotch"
                            />
                        </div>
                        <div className="flex gap-2 pt-2">
                            <button
                                type="button"
                                onClick={() => setVoidAuthModal({ open: false, ticketId: null, reason: '', manager_pin: '', error: '' })}
                                className="flex-1 py-2 rounded border border-white/15 text-gray-300 hover:text-white text-xs font-bold uppercase"
                            >
                                Cancel
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    try {
                                        if (voidAuthModal.mode === 'item') {
                                            const res = await fetch(`/api/orders/${voidAuthModal.ticketId}/void-item`, {
                                                method: 'POST',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({
                                                    item_id: voidAuthModal.itemId,
                                                    amount: voidAuthModal.itemAmount || 0,
                                                    reason: voidAuthModal.reason,
                                                    manager_pin: voidAuthModal.manager_pin
                                                })
                                            });
                                            const data = await res.json().catch(() => ({}));
                                            if (!res.ok) {
                                                setVoidAuthModal(prev => ({ ...prev, error: data.error || `Error ${res.status}` }));
                                                return;
                                            }
                                            if (Array.isArray(data.items)) {
                                                setCart(hydrateReturnedOrderItems(data.items));
                                            } else {
                                                const removeKey = voidAuthModal.cartItemId || voidAuthModal.itemId;
                                                setCart(prevCart => prevCart.filter(item => (item.cartItemId || item.id) !== removeKey));
                                            }
                                            if (data.order) {
                                                setActiveOpenTicket(prev => prev ? { ...prev, ...data.order } : prev);
                                            }
                                            fetchOpenTicketsData();
                                            setVoidAuthModal({ open: false, mode: 'ticket', ticketId: null, ticketIds: [], itemId: null, reason: '', manager_pin: '', error: '' });
                                            showToast('Item voided');
                                            return;
                                        }
                                        const ids = voidAuthModal.ticketIds?.length ? voidAuthModal.ticketIds : [voidAuthModal.ticketId];
                                        for (const id of ids) {
                                            const res = await fetch(`/api/orders/${id}`, {
                                                method: 'DELETE',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({
                                                    reason: voidAuthModal.reason,
                                                    manager_pin: voidAuthModal.manager_pin
                                                })
                                            });
                                            const data = await res.json().catch(() => ({}));
                                            if (!res.ok) {
                                                setVoidAuthModal(prev => ({ ...prev, error: data.error || `Error ${res.status}` }));
                                                return;
                                            }
                                        }
                                        setVoidAuthModal({ open: false, ticketId: null, ticketIds: [], reason: '', manager_pin: '', error: '' });
                                        setSelectedTicketIds([]);
                                        if (activeOpenTicket && ids.includes(activeOpenTicket.id)) {
                                            setCart([]);
                                            setActiveOpenTicket(null);
                                        }
                                        fetchOpenTicketsData();
                                        showToast('Ticket(s) voided');
                                    } catch (err) {
                                        setVoidAuthModal(prev => ({ ...prev, error: err.message || 'Network error' }));
                                    }
                                }}
                                className="flex-1 py-2 rounded bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold uppercase"
                            >
                                Confirm Void
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Open Tickets Modal */}
            {isOpenTicketsModalOpen && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-charcoal-dark border border-white/10 p-6 rounded-lg w-full max-w-4xl shadow-2xl relative max-h-[80vh] flex flex-col">
                        {/* Dynamic Action Bar */}
                        {selectedTicketIds.length > 0 ? (
                            <div className="flex items-center justify-between mb-6 bg-white/5 p-3 rounded-lg border border-butterscotch/30">
                                <span className="text-butterscotch font-medium">{selectedTicketIds.length} selected</span>
                                <div className="flex items-center gap-4">
                                    <button 
                                        onClick={() => {
                                            setVoidAuthModal({
                                                open: true,
                                                ticketId: selectedTicketIds[0],
                                                ticketIds: [...selectedTicketIds],
                                                reason: '',
                                                manager_pin: '',
                                                error: ''
                                            });
                                        }}
                                        className="text-gray-400 hover:text-red-400 transition-colors" title="Delete"
                                    ><Trash2 size={20} /></button>
                                    
                                    {selectedTicketIds.length === 1 && (
                                        <>
                                            <button 
                                                onClick={() => setIsMoveModalOpen(true)}
                                                className="text-gray-400 hover:text-white transition-colors" title="Move/Merge to..."
                                            ><ArrowRightLeft size={20} /></button>
                                            
                                            <button 
                                                onClick={async () => {
                                                    try {
                                                        const res = await fetch('/api/employees');
                                                        setEmployeesList(await readJsonArray(res, 'Employees'));
                                                    } catch (error) {
                                                        console.error('Failed to fetch employees:', error);
                                                        showToast('Unable to load employees');
                                                    }
                                                    setIsAssignModalOpen(true);
                                                }}
                                                className="text-gray-400 hover:text-white transition-colors" title="Assign to..."
                                            ><UserCircle size={20} /></button>
                                        </>
                                    )}
                                    <button onClick={() => setSelectedTicketIds([])} className="ml-4 text-gray-500 hover:text-white"><X size={20} /></button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <button 
                                    onClick={() => setIsOpenTicketsModalOpen(false)}
                                    className="absolute top-4 right-4 text-gray-400 hover:text-white transition-colors"
                                >
                                    <X size={24} />
                                </button>
                                <h2 className="text-xl font-bold text-butterscotch mb-6 uppercase tracking-wider">Open Tickets</h2>
                            </>
                        )}
                        
                        <div className="flex-1 overflow-auto custom-scrollbar">
                            <table className="w-full text-left text-gray-300">
                                <thead>
                                    <tr className="border-b border-white/10 text-gray-400">
                                        <th className="pb-3 w-12 px-4"></th>
                                        <th className="pb-3 font-medium px-4 cursor-pointer hover:text-butterscotch transition-colors" onClick={() => handleSort('ticket_name')}>
                                            Ticket {sortConfig.key === 'ticket_name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                        </th>
                                        <th className="pb-3 font-medium px-4 cursor-pointer hover:text-butterscotch transition-colors" onClick={() => handleSort('total_amount')}>
                                            Amount {sortConfig.key === 'total_amount' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                        </th>
                                        <th className="pb-3 font-medium px-4 cursor-pointer hover:text-butterscotch transition-colors" onClick={() => handleSort('created_at')}>
                                            Time {sortConfig.key === 'created_at' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                        </th>
                                        <th className="pb-3 font-medium px-4 cursor-pointer hover:text-butterscotch transition-colors" onClick={() => handleSort('employee_name')}>
                                            Employee {sortConfig.key === 'employee_name' && (sortConfig.direction === 'asc' ? '↑' : '↓')}
                                        </th>
                                        <th className="pb-3 w-20"></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sortedOpenTickets.length === 0 ? (
                                        <tr>
                                            <td colSpan="6" className="text-center py-8 text-gray-500">No open tickets found.</td>
                                        </tr>
                                    ) : (
                                        sortedOpenTickets.map(ticket => {
                                            const isSelected = selectedTicketIds.includes(ticket.id);
                                            return (
                                                <tr 
                                                    key={ticket.id} 
                                                    className={`border-b border-white/5 hover:bg-white/5 transition-colors ${isSelected ? 'bg-butterscotch/10' : ''}`}
                                                >
                                                    <td className="py-4 px-4" onClick={(e) => toggleTicketSelection(ticket.id, e)}>
                                                        {isSelected ? <CheckSquare className="text-butterscotch" size={20} /> : <Square className="text-gray-500" size={20} />}
                                                    </td>
                                                    <td className="py-4 px-4 text-white font-medium">{ticket.ticket_name || `Order #${ticket.id}`}</td>
                                                    <td className="py-4 px-4 text-butterscotch font-bold">₱{parseFloat(ticket.total_amount).toFixed(2)}</td>
                                                    <td className="py-4 px-4 text-sm text-gray-400">{new Date(ticket.created_at).toLocaleTimeString()}</td>
                                                    <td className="py-4 px-4">{ticket.employee_name || 'System'}</td>
                                                    <td className="py-4 px-4 text-right">
                                                        <button 
                                                            onClick={() => {
                                                                setActiveOpenTicket(ticket);
                                                                setCart(hydrateTicketItems(ticket.items));
                                                                setActiveDiscount(hydrateSavedDiscount(ticket));
                                                                if(ticket.dining_option_id) {
                                                                    const opt = diningOptions.find(d => d.id === ticket.dining_option_id);
                                                                    if(opt) setSelectedDiningOption(opt);
                                                                }
                                                                if(ticket.customer_id) {
                                                                    setCartCustomer({ id: ticket.customer_id, name: ticket.customer_name });
                                                                } else {
                                                                    setCartCustomer(null);
                                                                }
                                                                setIsOpenTicketsModalOpen(false);
                                                            }}
                                                            className="px-4 py-2 bg-butterscotch hover:bg-[#e5aa00] text-black font-bold text-sm rounded shadow-lg transition-all"
                                                        >
                                                            Open
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Sub-Modal: Move Ticket */}
            {isMoveModalOpen && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
                    <div className="bg-charcoal-dark border border-white/10 rounded-lg w-full max-w-2xl shadow-2xl relative flex flex-col max-h-[80vh]">
                        {/* Header */}
                        <div className="flex items-center justify-between p-4 border-b border-white/10 bg-black/40 rounded-t-lg">
                            <div className="flex items-center gap-3">
                                <ArrowRightLeft size={18} className="text-butterscotch" />
                                <h2 className="text-lg font-bold text-white">Move ticket to...</h2>
                            </div>
                            <button onClick={() => setIsMoveModalOpen(false)} className="text-gray-400 hover:text-white transition-colors">
                                <X size={22} />
                            </button>
                        </div>

                        {/* Table */}
                        <div className="flex-1 overflow-y-auto custom-scrollbar">
                            <table className="w-full text-sm">
                                <thead className="sticky top-0 bg-charcoal-dark z-10">
                                    <tr className="border-b border-white/10 text-gray-400 uppercase tracking-wider text-xs">
                                        <th className="py-3 px-4 text-left w-10"></th>
                                        <th className="py-3 px-4 text-left">Ticket</th>
                                        <th className="py-3 px-4 text-left">Amount</th>
                                        <th className="py-3 px-4 text-left">Time</th>
                                        <th className="py-3 px-4 text-left">Employee</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {openTicketsList.filter(t => t.id !== selectedTicketIds[0]).map(t => (
                                        <tr 
                                            key={t.id}
                                            onClick={async () => {
                                                const sourceTicket = openTicketsList.find(ot => ot.id === selectedTicketIds[0]);
                                                const isPredefined = openTicketsConfig?.predefinedTickets?.includes(sourceTicket?.ticket_name);
                                                
                                                try {
                                                    const res = await fetch(`/api/orders/${selectedTicketIds[0]}/merge`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json' },
                                                        body: JSON.stringify({ target_order_id: t.id, delete_source: !isPredefined })
                                                    });
                                                    if (res.ok) {
                                                        showToast('Ticket moved successfully');
                                                        setIsMoveModalOpen(false);
                                                        setSelectedTicketIds([]);
                                                        setActiveOpenTicket(null);
                                                        setCart([]);
                                                        fetchOpenTicketsData();
                                                    } else {
                                                        showToast('Failed to move ticket');
                                                    }
                                                } catch (e) { console.error(e); }
                                            }}
                                            className="border-b border-white/5 hover:bg-butterscotch/10 cursor-pointer transition-colors"
                                        >
                                            <td className="py-4 px-4">
                                                <Square className="text-gray-500" size={20} />
                                            </td>
                                            <td className="py-4 px-4 text-white font-medium">{t.ticket_name || `Order #${t.id}`}</td>
                                            <td className="py-4 px-4 text-butterscotch font-bold">₱{parseFloat(t.total_amount).toFixed(2)}</td>
                                            <td className="py-4 px-4 text-sm text-gray-400">{new Date(t.created_at).toLocaleTimeString()}</td>
                                            <td className="py-4 px-4 text-gray-300">{t.employee_name || 'System'}</td>
                                        </tr>
                                    ))}
                                    {openTicketsList.filter(t => t.id !== selectedTicketIds[0]).length === 0 && (
                                        <tr>
                                            <td colSpan="5" className="py-8 text-center text-gray-500">No other open tickets to move to</td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
            )}

            {/* Sub-Modal: Assign Ticket */}
            {isAssignModalOpen && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4">
                    <div className="bg-charcoal-dark border border-white/10 p-6 rounded-lg w-full max-w-md shadow-2xl relative flex flex-col">
                        <button onClick={() => setIsAssignModalOpen(false)} className="absolute top-4 left-4 text-gray-400 hover:text-white transition-colors">
                            <ArrowRightLeft size={20} />
                        </button>
                        <h2 className="text-lg font-bold text-white mb-4 text-center">Assign ticket to...</h2>
                        <div className="space-y-2 max-h-64 overflow-y-auto custom-scrollbar">
                            {employeesList.map(emp => (
                                <button 
                                    key={emp.id}
                                    onClick={async () => {
                                        try {
                                            const res = await fetch(`/api/orders/${selectedTicketIds[0]}/assign`, {
                                                method: 'PUT',
                                                headers: { 'Content-Type': 'application/json' },
                                                body: JSON.stringify({ user_id: emp.id })
                                            });
                                            if (res.ok) {
                                                showToast(`Assigned to ${emp.username}`);
                                                setIsAssignModalOpen(false);
                                                setSelectedTicketIds([]);
                                                fetchOpenTicketsData();
                                            }
                                        } catch (e) {}
                                    }}
                                    className="w-full text-left bg-black/30 hover:bg-butterscotch hover:text-black text-gray-300 p-3 rounded transition-colors font-medium border border-white/5 flex items-center gap-3"
                                >
                                    <UserCircle size={18} /> {emp.username} {emp.name ? `(${emp.name})` : ''}
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}            {/* Toast Notification */}
            {toastMessage && (
                <div className="absolute top-8 left-1/2 -translate-x-1/2 z-[100] bg-charcoal-dark border border-butterscotch text-white px-6 py-4 rounded-xl shadow-[0_0_20px_rgba(251,221,5,0.2)] flex items-center gap-3 animate-in fade-in slide-in-from-top-4 duration-300">
                    <CheckCircle2 className="text-butterscotch" size={24} />
                    <span className="font-medium tracking-wide">{toastMessage}</span>
                </div>
            )}

            {/* Edit Cart Item Modal */}
            {editingCartItem && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4" onClick={() => setEditingCartItem(null)}>
                    <div className="bg-[#2a2a2a] border border-white/10 rounded-xl w-full max-w-sm shadow-2xl p-5 animate-in fade-in zoom-in-95 duration-200" onClick={e => e.stopPropagation()}>
                        {/* Item Header */}
                        <div className="flex items-center justify-between mb-5">
                            <div>
                                <h3 className="text-white font-bold text-lg">{editingCartItem.name}</h3>
                                <p className="text-gray-400 text-sm">₱{editingCartItem.price.toFixed(2)} / ea</p>
                            </div>
                            <button onClick={() => setEditingCartItem(null)} className="text-gray-400 hover:text-white transition-colors">
                                <X size={22} />
                            </button>
                        </div>

                        {/* Quantity */}
                        <div className="mb-5">
                            <label className="block text-gray-400 text-xs uppercase tracking-wider mb-2">Quantity</label>
                            <div className="flex items-center bg-black/30 rounded-lg p-2">
                                <button 
                                    onClick={() => setEditingCartItem(prev => ({ ...prev, tempQty: Math.max(1, prev.tempQty - 1) }))}
                                    className="w-10 h-10 flex-shrink-0 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white flex items-center justify-center transition-colors"
                                >
                                    <Minus size={18} />
                                </button>
                                <input 
                                    type="number" 
                                    value={editingCartItem.tempQty}
                                    onChange={e => {
                                        const val = e.target.value === '' ? '' : parseInt(e.target.value);
                                        setEditingCartItem(prev => ({ ...prev, tempQty: val }));
                                    }}
                                    onBlur={() => {
                                        let val = parseInt(editingCartItem.tempQty);
                                        const maxQty = Math.floor(parseFloat(editingCartItem.in_stock || 0));
                                        if (isNaN(val) || val < 1) val = 1;
                                        if (val > maxQty) {
                                            val = maxQty;
                                            showToast(`Only ${maxQty} available`);
                                        }
                                        setEditingCartItem(prev => ({ ...prev, tempQty: val }));
                                    }}
                                    className="flex-1 min-w-0 bg-transparent text-white text-center text-2xl font-bold focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                    min="1"
                                />
                                <button 
                                    onClick={() => {
                                        const maxQty = Math.floor(parseFloat(editingCartItem.in_stock || 0));
                                        setEditingCartItem(prev => (parseInt(prev.tempQty) || 0) < maxQty ? ({ ...prev, tempQty: (parseInt(prev.tempQty) || 0) + 1 }) : prev);
                                    }}
                                    className="w-10 h-10 flex-shrink-0 rounded-lg bg-white/5 hover:bg-white/10 text-gray-300 hover:text-white flex items-center justify-center transition-colors"
                                >
                                    <Plus size={18} />
                                </button>
                            </div>
                            <div className="flex justify-between items-center mt-2">
                                <p className="text-sm text-butterscotch font-medium">
                                    Subtotal: ₱{(editingCartItem.price * editingCartItem.tempQty).toFixed(2)}
                                </p>
                                <p className="text-xs text-gray-500">
                                    {Math.floor(editingCartItem.in_stock || 0)} in stock
                                </p>
                            </div>
                        </div>

                        {/* Comment */}
                        <div className="mb-5">
                            <label className="text-gray-400 text-xs uppercase tracking-wider mb-2 flex items-center gap-2">
                                <MessageSquare size={12} /> Comment
                            </label>
                            <textarea 
                                value={editingCartItem.tempComment}
                                onChange={e => setEditingCartItem(prev => ({ ...prev, tempComment: e.target.value }))}
                                className="w-full bg-black/30 border border-white/10 rounded-lg p-3 text-white text-sm focus:outline-none focus:border-butterscotch transition-colors resize-none h-20 mt-1"
                                placeholder="e.g. No onions, extra spicy..."
                            />
                        </div>

                        {/* Actions */}
                        <div className="flex gap-3">
                            <button 
                                onClick={() => {
                                    removeFromCart(editingCartItem.cartItemId || editingCartItem.id);
                                    setEditingCartItem(null);
                                }}
                                className="flex-1 bg-red-500/10 border border-red-500/20 text-red-400 font-bold py-3 rounded-lg hover:bg-red-500/20 transition-colors uppercase tracking-wider text-sm flex items-center justify-center gap-2"
                            >
                                <Trash2 size={14} /> Remove
                            </button>
                            <button 
                                disabled={parseInt(editingCartItem.tempQty) > Math.floor(parseFloat(editingCartItem.in_stock || 0)) || isNaN(parseInt(editingCartItem.tempQty)) || parseInt(editingCartItem.tempQty) < 1}
                                onClick={() => {
                                    let finalQty = parseInt(editingCartItem.tempQty);
                                    if (isNaN(finalQty) || finalQty < 1) finalQty = 1;
                                    const maxQty = Math.floor(parseFloat(editingCartItem.in_stock || 0));
                                    if (editingCartItem.in_stock && finalQty > maxQty) finalQty = maxQty;
                                    
                                    setCart(prev => prev.map(ci => 
                                        (ci.cartItemId || ci.id) === (editingCartItem.cartItemId || editingCartItem.id) 
                                            ? { ...ci, quantity: finalQty, comment: editingCartItem.tempComment.trim() || undefined }
                                            : ci
                                    ));
                                    setEditingCartItem(null);
                                }}
                                className="flex-1 bg-butterscotch text-black font-bold py-3 rounded-lg hover:bg-white transition-colors uppercase tracking-wider text-sm disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:bg-butterscotch"
                            >
                                Save
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Clear Modal */}
            {isConfirmClearOpen && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
                    <div className="bg-[#2a2a2a] border border-white/10 rounded-xl w-full max-w-sm shadow-2xl p-6 flex flex-col items-center gap-5 animate-in fade-in zoom-in-95 duration-200">
                        <div className="w-14 h-14 rounded-full bg-red-500/10 flex items-center justify-center">
                            <Trash2 className="text-red-400" size={28} />
                        </div>
                        <h3 className="text-white text-lg font-bold text-center">
                            {activeOpenTicket ? 'Void this ticket?' : 'Clear current order?'}
                        </h3>
                        <p className="text-gray-400 text-sm text-center leading-relaxed">
                            {activeOpenTicket 
                                ? `Are you sure you want to remove "${activeOpenTicket.ticket_name || 'this ticket'}"? This will void the ticket and clear all items.`
                                : 'Are you sure you want to clear all items from the current order?'
                            }
                        </p>
                        <div className="flex gap-3 w-full mt-2">
                            <button 
                                onClick={() => setIsConfirmClearOpen(false)}
                                className="flex-1 bg-white/5 border border-white/10 text-gray-300 font-bold py-3 rounded-lg hover:bg-white/10 transition-colors uppercase tracking-wider text-sm"
                            >
                                Cancel
                            </button>
                            <button 
                                onClick={() => {
                                    if (activeOpenTicket) {
                                        setIsConfirmClearOpen(false);
                                        setVoidAuthModal({
                                            open: true,
                                            ticketId: activeOpenTicket.id,
                                            ticketIds: [activeOpenTicket.id],
                                            reason: '',
                                            manager_pin: '',
                                            error: ''
                                        });
                                        return;
                                    }
                                    clearCart();
                                    setActiveOpenTicket(null);
                                    setIsConfirmClearOpen(false);
                                    showToast('Order cleared');
                                }}
                                className="flex-1 bg-red-500 hover:bg-red-600 text-white font-bold py-3 rounded-lg transition-colors uppercase tracking-wider text-sm"
                            >
                                {activeOpenTicket ? 'Void' : 'Clear'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Confirm Reload / Unsaved Items Modal */}
            {isConfirmReloadOpen && (
                <div className="absolute inset-0 bg-black/75 backdrop-blur-md z-[80] flex items-center justify-center p-4">
                    <div className="bg-[#1f2024] border border-butterscotch/30 rounded-2xl w-full max-w-sm shadow-2xl p-6 flex flex-col items-center gap-4 animate-in fade-in zoom-in-95 duration-200">
                        <div className="w-16 h-16 rounded-2xl bg-butterscotch/15 border border-butterscotch/30 text-butterscotch flex items-center justify-center shadow-lg shadow-butterscotch/10">
                            <AlertCircle size={32} />
                        </div>
                        <div className="text-center">
                            <h3 className="text-white text-lg font-black tracking-wide uppercase">
                                Unsaved Ticket Changes
                            </h3>
                            <p className="text-gray-400 text-xs mt-2 leading-relaxed">
                                You currently have <span className="text-butterscotch font-bold">{cart.length} item{cart.length > 1 ? 's' : ''}</span> in the active order that have not been saved or charged.
                            </p>
                            <p className="text-gray-500 text-[11px] mt-1">
                                Reloading the application now will discard these items.
                            </p>
                        </div>
                        <div className="flex gap-3 w-full mt-3">
                            <button 
                                onClick={() => setIsConfirmReloadOpen(false)}
                                className="flex-1 bg-white/5 hover:bg-white/10 border border-white/10 text-gray-200 font-bold py-3.5 rounded-xl transition-all uppercase tracking-wider text-xs active:scale-95 cursor-pointer"
                            >
                                Stay on Ticket
                            </button>
                            <button 
                                onClick={() => {
                                    window.removeEventListener('beforeunload', () => {});
                                    window.location.reload();
                                }}
                                className="flex-1 bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-red-500/20 uppercase tracking-wider text-xs active:scale-95 cursor-pointer"
                            >
                                Discard & Reload
                            </button>
                        </div>
                    </div>
                </div>
            )}


            {/* Edit Ticket Modal */}
            {isEditTicketOpen && activeOpenTicket && (
                <div className="absolute inset-0 bg-black/60 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
                    <div className="bg-[#2a2a2a] border border-white/10 rounded-xl w-full max-w-md shadow-2xl p-6 animate-in fade-in zoom-in-95 duration-200">
                        <div className="flex items-center justify-between mb-6">
                            <h3 className="text-xl font-bold text-butterscotch uppercase tracking-wider">Edit Ticket</h3>
                            <button onClick={() => setIsEditTicketOpen(false)} className="text-gray-400 hover:text-white transition-colors">
                                <X size={22} />
                            </button>
                        </div>
                        
                        <div className="space-y-4">
                            <div>
                                <label className="block text-gray-400 text-sm mb-2">Ticket Name</label>
                                <input 
                                    type="text" 
                                    value={editTicketName}
                                    onChange={(e) => setEditTicketName(e.target.value)}
                                    className="w-full bg-black/30 border border-white/10 rounded p-3 text-white focus:outline-none focus:border-butterscotch transition-colors"
                                    placeholder="Enter new ticket name"
                                    autoFocus
                                />
                            </div>
                            
                            {openTicketsConfig?.usePredefined && openTicketsConfig.predefinedTickets?.length > 0 && (
                                <div>
                                    <label className="block text-gray-400 text-sm mb-2">Or select predefined</label>
                                    <div className="grid grid-cols-2 gap-2">
                                        {openTicketsConfig.predefinedTickets.map((name, i) => {
                                            const isUsed = openTicketsList.some(ot => ot.ticket_name === name && ot.id !== activeOpenTicket.id);
                                            return (
                                                <button 
                                                    key={i}
                                                    disabled={isUsed}
                                                    onClick={() => setEditTicketName(name)}
                                                    className={`p-3 rounded text-left font-medium border transition-colors ${
                                                        editTicketName === name 
                                                        ? 'bg-butterscotch text-black border-butterscotch'
                                                        : isUsed 
                                                            ? 'bg-black/10 opacity-30 cursor-not-allowed text-gray-500 border-white/5'
                                                            : 'bg-black/30 hover:bg-butterscotch hover:text-black text-gray-300 border-white/5'
                                                    }`}
                                                >
                                                    {name} {isUsed ? '(In Use)' : ''}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                            <button 
                                disabled={!editTicketName.trim()}
                                onClick={async () => {
                                    if (!editTicketName.trim()) {
                                        showToast('Please enter a ticket name');
                                        return;
                                    }
                                    
                                    try {
                                        const res = await fetch(`/api/orders/${activeOpenTicket.id}`, {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ 
                                                ticket_name: editTicketName.trim(),
                                                items: cart,
                                                total_amount: total,
                                                dining_option_id: selectedDiningOption?.id || null,
                                                discount_id: activeDiscount ? activeDiscount.id : null,
                                                discount_name: activeDiscount?.name || null,
                                                discount_amount: discountAmount
                                            })
                                        });
                                        if (res.ok) {
                                            setActiveOpenTicket(prev => ({ ...prev, ticket_name: editTicketName.trim() }));
                                            setIsEditTicketOpen(false);
                                            fetchOpenTicketsData();
                                            showToast('Ticket updated');
                                        } else {
                                            showToast('Failed to update ticket');
                                        }
                                    } catch(e) { showToast('Error updating ticket'); }
                                }}
                                className="w-full bg-butterscotch text-black font-bold p-3 rounded-lg uppercase tracking-wider hover:bg-white transition-colors disabled:opacity-50"
                            >
                                Save Changes
                            </button>
                        </div>
                    </div>
                </div>
            )}

            <CustomerSelectionModal 
                isOpen={isCustomerModalOpen}
                onClose={() => setIsCustomerModalOpen(false)}
                onSelect={(customer) => setCartCustomer(customer)}
            />

            <AddItemModal 
                isOpen={isAddItemModalOpen}
                onClose={() => setIsAddItemModalOpen(false)}
                activeGridSlot={activeGridSlot}
                posPages={posPages}
                setPosPages={setPosPages}
                branchId={cashier?.activeBranch?.id || null}
                posDeviceId={localStorage.getItem('pos_device_id') || null}
            />

            {/* Split Ticket Modal */}
            <SplitTicketModal
                isOpen={isSplitTicketModalOpen}
                onClose={() => setIsSplitTicketModalOpen(false)}
                originalTicket={activeOpenTicket ? { ...activeOpenTicket, items: cart } : (cart.length > 0 ? {
                    id: null,
                    ticket_name: 'Current Order',
                    items: cart,
                    branch_id: cashier?.activeBranch?.id || null,
                    pos_device_id: localStorage.getItem('pos_device_id') || null,
                    customer_id: cartCustomer?.id || null,
                    dining_option_id: selectedDiningOption?.id || null,
                    discount_id: activeDiscount?.id || null,
                    discount_name: activeDiscount?.name || null,
                    discount_amount: discountAmount,
                    total_amount: total,
                    pax: 1
                } : null)}
                showToast={showToast}
                openTicketsConfig={openTicketsConfig}
                openTicketsList={openTicketsList}
                clearCart={clearCart}
                onSaveSuccess={() => {
                    // Refresh open tickets data and close current active ticket view if split was successful
                    fetchOpenTicketsData();
                    setActiveOpenTicket(null);
                    setCart([]);
                }}
            />

            {/* Table Selector Modal */}
            {isTableSelectorModalOpen && (
                <TableSelectorModal 
                    branchId={cashier?.activeBranch?.id || null}
                    openTicketsList={openTicketsList}
                    onSelectTable={(table, area) => {
                        setIsTableSelectorModalOpen(false);
                        const existingTickets = (openTicketsList || []).filter(ot => ot.table_id === table.id);
                        if (cart.length > 0) {
                            if (activeOpenTicket) {
                                if (existingTickets.length > 0 && !canExecuteMoveOrMerge({ confirmed: window.confirm(`Move ticket to occupied table ${table.combinedName || table.name}?`) })) {
                                    return;
                                }
                                // If the ticket was already saved with a name, map directly to this table!
                                handleSaveTicket(activeOpenTicket.ticket_name, table.id, activeOpenTicket.pax || 1);
                            } else {
                                if (existingTickets.length > 0) {
                                    const decision = resolveOccupiedTableAction({
                                        cartLength: cart.length,
                                        existingTickets,
                                        choice: window.confirm(`Table ${table.combinedName || table.name} already has an open ticket. Add to existing ticket? (Cancel to abort)`) ? 'add_to_existing' : 'cancel'
                                    });
                                    if (decision.action === 'cancel') return;
                                    if (decision.action === 'merge_into_existing') {
                                        const targetTicket = existingTickets.find(t => t.id === decision.ticketId) || existingTickets[0];
                                        const mergedItems = [...(targetTicket.items || []), ...cart];
                                        setActiveOpenTicket(targetTicket);
                                        setCart(mergedItems);
                                        showToast(`Added items to ${targetTicket.ticket_name || `Ticket #${targetTicket.id}`}`);
                                        return;
                                    }
                                }
                                setTicketNamePrompt({ 
                                    tableId: table.id, 
                                    tableName: table.combinedName || table.name, 
                                    capacity: table.totalCapacity || table.capacity || 4 
                                });
                            }
                        } else {
                            setActiveTablePreview({
                                table,
                                area,
                                tickets: existingTickets
                            });
                        }
                    }}
                    onClose={() => setIsTableSelectorModalOpen(false)}
                />
            )}

            {ticketNamePrompt && (
                <TicketNamePromptModal
                    tableName={`Table ${ticketNamePrompt.tableName}`}
                    capacity={ticketNamePrompt.capacity}
                    openTicketsList={openTicketsList}
                    onConfirm={(finalName, pax) => {
                        handleSaveTicket(finalName, ticketNamePrompt.tableId, pax);
                        setTicketNamePrompt(null);
                    }}
                    onClose={() => setTicketNamePrompt(null)}
                />
            )}

            {/* Table Preview Modal */}
            {activeTablePreview && (
                <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                    <div className="bg-charcoal-dark border border-white/10 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
                        {/* Header */}
                        <div className="flex justify-between items-center p-6 border-b border-white/10 bg-black/40">
                            <div>
                                <h2 className="text-2xl font-bold text-white uppercase tracking-widest">
                                    Table {activeTablePreview.table.name}
                                </h2>
                                <p className="text-gray-400 text-sm mt-1">{activeTablePreview.area.name}</p>
                            </div>
                            <button 
                                onClick={() => setActiveTablePreview(null)}
                                className="text-gray-400 hover:text-white transition-colors"
                            >
                                <X size={28} />
                            </button>
                        </div>
                        
                        {/* Content */}
                        <div className="p-6 overflow-y-auto flex-1 custom-scrollbar space-y-6">
                            {activeTablePreview.tickets.length === 0 ? (
                                <div className="text-center py-12">
                                    <p className="text-gray-400 text-lg mb-6">No active tickets for this table.</p>
                                    <button 
                                        onClick={() => {
                                            setActiveTablePreview(null);
                                            setCartCustomer(null);
                                            setCart([]);
                                            setTotal(0);
                                            setActiveDiscount(null);
                                            setActiveOpenTicket(null);
                                            setIsSidebarOpen(false);
                                            setCurrentView('Sales');
                                        }}
                                        className="bg-butterscotch hover:bg-butterscotch-dark text-charcoal font-bold px-8 py-3 rounded-xl transition-all shadow-lg uppercase tracking-widest"
                                    >
                                        Create New Ticket
                                    </button>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    {activeTablePreview.tickets.map(ticket => (
                                        <div key={ticket.id} className="bg-white/5 border border-white/10 rounded-xl overflow-hidden group hover:border-butterscotch/50 transition-colors">
                                            {/* Ticket Header */}
                                            <div className="p-4 bg-black/20 flex justify-between items-center">
                                                <div>
                                                    <h3 className="text-white font-bold text-lg">{ticket.ticket_name}</h3>
                                                    <div className="flex items-center gap-4 text-xs text-gray-400 mt-1">
                                                        <span><Clock size={12} className="inline mr-1"/>{new Date(ticket.created_at).toLocaleTimeString()}</span>
                                                        <span>By: {ticket.employee_name}</span>
                                                        {ticket.customer_name && (
                                                            <span className="text-butterscotch flex items-center gap-1">
                                                                <UserCircle size={12} />
                                                                {ticket.customer_name}
                                                            </span>
                                                        )}
                                                    </div>
                                                </div>
                                                <div className="text-right">
                                                    <div className="text-butterscotch font-bold text-xl">₱{parseFloat(ticket.total_amount).toFixed(2)}</div>
                                                    <button 
                                                        onClick={() => {
                                                            // Load into POS directly from the ticket object
                                                            setActiveOpenTicket(ticket);
                                                            setCart(ticket.items ? hydrateTicketItems(ticket.items.map(item => ({...item, quantity: parseFloat(item.quantity)}))) : []);
                                                            if (ticket.customer_id) {
                                                                setCartCustomer({
                                                                    id: ticket.customer_id,
                                                                    name: ticket.customer_name
                                                                });
                                                            } else {
                                                                setCartCustomer(null);
                                                            }
                                                            setActiveDiscount(hydrateSavedDiscount(ticket));
                                                            if(ticket.dining_option_id) {
                                                                const opt = diningOptions.find(d => d.id === ticket.dining_option_id);
                                                                if(opt) setSelectedDiningOption(opt);
                                                            }
                                                            setActiveTablePreview(null);
                                                            setIsSidebarOpen(false);
                                                            setCurrentView('Sales');
                                                        }}
                                                        className="mt-2 text-xs bg-charcoal border border-butterscotch text-butterscotch px-3 py-1 rounded hover:bg-butterscotch hover:text-charcoal transition-colors font-bold uppercase tracking-wider"
                                                    >
                                                        Open in POS
                                                    </button>
                                                </div>
                                            </div>
                                            
                                            {/* Ticket Details (Items) */}
                                            <div className="p-4 bg-white/5 border-t border-white/5">
                                                <div className="space-y-2 max-h-40 overflow-y-auto custom-scrollbar pr-2">
                                                    {ticket.items && ticket.items.map((item, idx) => (
                                                        <div key={idx} className="flex justify-between text-sm text-gray-300 border-b border-white/5 pb-1 last:border-0 last:pb-0">
                                                            <div className="flex gap-2">
                                                                <span className="text-butterscotch font-bold">{item.quantity}x</span>
                                                                <span>{item.name}</span>
                                                            </div>
                                                            <span>₱{(parseFloat(item.price) * parseFloat(item.quantity)).toFixed(2)}</span>
                                                        </div>
                                                    ))}
                                                    {(!ticket.items || ticket.items.length === 0) && (
                                                        <div className="text-gray-500 text-sm italic">No items</div>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Ticket Save Print Checker Modal */}
            <TicketSavePrintModal
                isOpen={ticketSavePrintModal.isOpen}
                onClose={() => setTicketSavePrintModal(prev => ({ ...prev, isOpen: false }))}
                ticketDetails={ticketSavePrintModal.ticketDetails}
                initialStatus={ticketSavePrintModal.initialStatus}
            />

            {/* Product Options Modal (Modifiers & Variants) */}
            <ProductOptionsModal
                isOpen={!!selectedProductForOptions || !!editingCustomItem}
                product={editingCustomItem ? editingCustomItem.product : selectedProductForOptions}
                initialItem={editingCustomItem ? editingCustomItem.item : null}
                isEdit={!!editingCustomItem}
                availableDiscounts={availableDiscounts}
                onClose={() => { setSelectedProductForOptions(null); setEditingCustomItem(null); }}
                onAddToCart={editingCustomItem ? handleReplaceCustomizedItem : handleAddCustomizedItem}
            />
        </div>
        </PullToRefresh>
    );
};
