import React, { useState, useEffect } from 'react';
import { Plus, ArrowLeft } from 'lucide-react';
import { isProductSellable, mergePageProduct, readJsonArray } from '../utils/apiData';
import { cacheEntity, getCachedEntity } from '../utils/offlineQueue';

export default function ItemsGrid({ 
    addToCart, 
    applyDiscount, 
    setupMode, 
    activePage, 
    onSlotClick, 
    onLongPress, 
    onMoveSlot,
    homeLayout = 'grid', 
    branchId,
    refreshKey = 0,
    onProductsLoaded
}) {
    const [products, setProducts] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [retryCount, setRetryCount] = useState(0);
    const [activeCategoryId, setActiveCategoryId] = useState(null);
    const [activeCategoryName, setActiveCategoryName] = useState('');
    const [draggedSlotIndex, setDraggedSlotIndex] = useState(null);
    const [dragOverSlotIndex, setDragOverSlotIndex] = useState(null);

    const getInitials = (name) => {
        if (!name) return '';
        return name.split(' ').map(word => word.charAt(0).toUpperCase()).slice(0, 2).join('');
    };

    useEffect(() => {
        const fetchProducts = async () => {
            setIsLoading(true);
            setLoadError('');
            try {
                const url = branchId ? `/api/products?branch_id=${branchId}` : '/api/products';
                const res = await fetch(url);
                const data = await readJsonArray(res, 'Products');
                setProducts(data);
                onProductsLoaded?.(data);
                await cacheEntity(`products_${branchId || 'all'}`, data);
            } catch (err) {
                console.error('Failed to fetch products', err);
                const cached = await getCachedEntity(`products_${branchId || 'all'}`);
                if (Array.isArray(cached) && cached.length > 0) {
                    setProducts(cached);
                    onProductsLoaded?.(cached);
                    setLoadError('');
                } else {
                    setProducts([]);
                    onProductsLoaded?.([]);
                    setLoadError(err.message || 'Products could not be loaded');
                }
            } finally {
                setIsLoading(false);
            }
        };

        fetchProducts();
    }, [branchId, retryCount, refreshKey, onProductsLoaded]);

    // Reset category filter if activePage changes or we enter setup mode
    useEffect(() => {
        setActiveCategoryId(null);
    }, [activePage?.id, setupMode]);

    if (isLoading) {
        return (
            <div className="flex h-full items-center justify-center text-gray-500">
                Loading items...
            </div>
        );
    }

    if (loadError) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <p className="text-sm text-red-300">{loadError}</p>
                <button
                    type="button"
                    onClick={() => setRetryCount(count => count + 1)}
                    className="rounded-lg border border-butterscotch/60 px-4 py-2 text-xs font-bold uppercase tracking-wider text-butterscotch"
                >
                    Retry loading products
                </button>
            </div>
        );
    }

    const renderProductCard = (product) => {
        const hasVars = Boolean(product.hasVariants && Array.isArray(product.generatedVariants) && product.generatedVariants.length > 0);
        const totalVariantStock = hasVars 
            ? product.generatedVariants.reduce((sum, v) => sum + parseFloat(v.stock || 0), 0)
            : 0;
        const isOutOfStock = Boolean(product.track_stock) && (hasVars ? totalVariantStock <= 0 : parseFloat(product.in_stock || 0) <= 0);
        const isUnavailable = product.is_available === false || product.available === false;
        const isDisabled = !isProductSellable(product);
        const isList = homeLayout === 'list';
        
        return (
            <button 
                key={product.id}
                className={`glass-card flex ${isList ? 'flex-row items-center h-16 min-h-[4rem]' : 'flex-col h-32'} rounded-xl overflow-hidden border transition-all group relative ${isDisabled ? 'border-red-500/20 opacity-50 cursor-not-allowed' : 'border-white/5 hover:border-butterscotch/50'}`}
                onClick={() => !isDisabled && addToCart && addToCart(product)}
                disabled={isDisabled}
            >
                {/* Image or Initial block */}
                {product.image_url ? (
                    <div className={`${isList ? 'w-20 h-full' : 'h-20 w-full'} overflow-hidden shrink-0`}>
                        <img src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
                    </div>
                ) : (
                    <div className={`${isList ? 'w-16 h-full' : 'h-20 w-full'} flex items-center justify-center shrink-0 transition-opacity group-hover:opacity-90`} style={{ backgroundColor: product.label_color || '#fbbd05' }}>
                        <span className="text-black/80 font-bold text-lg tracking-wider drop-shadow-sm">{getInitials(product.name)}</span>
                    </div>
                )}
                
                {/* Out of Stock Badge */}
                {isDisabled && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-10">
                        <span className="bg-red-500/90 text-white text-[10px] font-bold px-2 py-1 rounded uppercase tracking-wider">{isUnavailable ? 'Unavailable' : 'Out of Stock'}</span>
                    </div>
                )}
                
                {/* Content Details */}
                <div className="flex-1 px-4 py-2 flex items-center justify-between w-full min-w-0">
                    <div className="text-left min-w-0 pr-3">
                        <span className="text-white font-semibold text-sm leading-snug line-clamp-1 group-hover:text-butterscotch transition-colors block">
                            {product.name}
                        </span>
                        <span className="text-gray-500 text-xs">
                            {product.track_stock ? (
                                hasVars 
                                    ? `${Math.floor(totalVariantStock)} left`
                                    : (product.in_stock != null ? `${Math.floor(product.in_stock)} left` : '')
                            ) : ''}
                        </span>
                    </div>
                    <div className="text-right shrink-0">
                        <span className="text-butterscotch font-bold text-sm">
                            ₱{Number(product.price).toFixed(2)}
                        </span>
                    </div>
                </div>
            </button>
        );
    };

    // 1. If we are in category filter mode (normal mode, clicked a category on a page)
    if (activeCategoryId && !setupMode) {
        const categoryProducts = products.filter(p => p.category_id === activeCategoryId);
        return (
            <div className="flex flex-col h-full overflow-hidden p-4">
                <div className="flex items-center gap-4 mb-4 pb-4 border-b border-white/10 shrink-0">
                    <button 
                        onClick={() => setActiveCategoryId(null)}
                        className="bg-black/30 hover:bg-white/10 p-2 rounded-lg text-white transition-colors"
                    >
                        <ArrowLeft size={20} />
                    </button>
                    <h2 className="text-lg font-bold text-white">{activeCategoryName}</h2>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <div className={homeLayout === 'list' ? "flex flex-col gap-2 pb-20" : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 pb-20"}>
                        {categoryProducts.length > 0 ? categoryProducts.map(renderProductCard) : (
                            <div className="col-span-full text-center py-10 text-gray-500">No products in this category</div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    const handleTouchStart = (e) => {
        const timer = setTimeout(() => {
            // We need a way to trigger setupMode toggle, but ItemsGrid only receives setupMode, it doesn't have setSetupMode.
            // I should pass setSetupMode from PosTerminal. 
            // Wait, we can just pass onLongPress prop from PosTerminal to ItemsGrid.
            if (onLongPress) onLongPress();
        }, 800); // 800ms for long press
        e.target.dataset.timer = timer;
    };

    const handleTouchEnd = (e) => {
        const timer = e.target.dataset.timer;
        if (timer) {
            clearTimeout(timer);
            delete e.target.dataset.timer;
        }
    };

    // 2. If a Custom Page is active
    if (activePage) {
        // Render 25 slots (5x5)
        const totalSlots = 25;
        const pageItems = Array.isArray(activePage.items) ? activePage.items : [];
        const slots = Array.from({ length: totalSlots }, (_, i) => {
            const item = pageItems.find(it => Number(it.grid_index) === i);
            return { index: i, item };
        });

        const isList = homeLayout === 'list';

        // When in list view and not in setup mode, only show configured items (don't render 20 blank invisible rows!)
        const visibleSlots = (!setupMode && isList) 
            ? slots.filter(s => s.item) 
            : slots;

        return (
            <div 
                className={isList ? "flex flex-col gap-2 p-2 sm:p-4 h-full pb-24 md:pb-20 overflow-y-auto custom-scrollbar" : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 p-2 sm:p-4 h-full pb-24 md:pb-20 overflow-y-auto custom-scrollbar"}
                onTouchStart={handleTouchStart}
                onTouchEnd={handleTouchEnd}
                onMouseDown={handleTouchStart}
                onMouseUp={handleTouchEnd}
                onMouseLeave={handleTouchEnd}
            >
                {visibleSlots.map(slot => {
                    const isBeingDragged = draggedSlotIndex === slot.index;
                    const isDragTarget = dragOverSlotIndex === slot.index;

                    const dragProps = setupMode ? {
                        draggable: Boolean(slot.item),
                        onDragStart: (e) => {
                            if (!slot.item) return;
                            e.dataTransfer.setData('text/plain', slot.index.toString());
                            e.dataTransfer.effectAllowed = 'move';
                            setDraggedSlotIndex(slot.index);
                        },
                        onDragEnd: () => {
                            setDraggedSlotIndex(null);
                            setDragOverSlotIndex(null);
                        },
                        onDragOver: (e) => {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverSlotIndex !== slot.index) {
                                setDragOverSlotIndex(slot.index);
                            }
                        },
                        onDragLeave: (e) => {
                            // Only reset if leaving the button boundary
                            if (e.currentTarget.contains(e.relatedTarget)) return;
                            if (dragOverSlotIndex === slot.index) {
                                setDragOverSlotIndex(null);
                            }
                        },
                        onDrop: (e) => {
                            e.preventDefault();
                            const fromIndexStr = e.dataTransfer.getData('text/plain');
                            const fromIndex = fromIndexStr !== '' ? parseInt(fromIndexStr, 10) : draggedSlotIndex;
                            const targetIndex = slot.index;
                            
                            setDraggedSlotIndex(null);
                            setDragOverSlotIndex(null);
                            
                            if (fromIndex != null && !isNaN(fromIndex) && fromIndex !== targetIndex && onMoveSlot) {
                                onMoveSlot(fromIndex, targetIndex);
                            }
                        }
                    } : {};

                    if (slot.item) {
                        const { item } = slot;
                        
                        if (item.type === 'product') {
                            const fullProduct = mergePageProduct(item, products);
                            const hasVars = Boolean(fullProduct.hasVariants && Array.isArray(fullProduct.generatedVariants) && fullProduct.generatedVariants.length > 0);
                            const totalVariantStock = hasVars
                                ? fullProduct.generatedVariants.reduce((sum, v) => sum + parseFloat(v.stock || 0), 0)
                                : 0;
                            const isDisabled = !isProductSellable(fullProduct);
                            
                            return (
                                <button 
                                    key={slot.index}
                                    {...dragProps}
                                    className={`glass-card flex ${isList ? 'flex-row items-center h-16 min-h-[4rem]' : 'flex-col h-32'} rounded-xl overflow-hidden border transition-all group relative cursor-pointer ${
                                        isBeingDragged ? 'opacity-40 scale-95 border-dashed border-butterscotch' : ''
                                    } ${
                                        isDragTarget ? 'ring-2 ring-butterscotch bg-butterscotch/20 border-butterscotch' : ''
                                    } ${setupMode ? 'border-blue-500 hover:border-blue-400 cursor-grab active:cursor-grabbing' : isDisabled ? 'border-red-500/20 opacity-50 cursor-not-allowed' : 'border-white/5 hover:border-butterscotch/50'}`}
                                    onClick={() => {
                                        if (setupMode) {
                                            onSlotClick(slot.index);
                                        } else if (!isDisabled && addToCart) {
                                            addToCart(fullProduct);
                                        }
                                    }}
                                    disabled={!setupMode && isDisabled}
                                >
                                    {/* Thumbnail or Initial Badge */}
                                    {fullProduct.image_url ? (
                                        <div className={`${isList ? 'w-20 h-full' : 'h-20 w-full'} overflow-hidden shrink-0`}>
                                            <img src={fullProduct.image_url} alt={fullProduct.name} className="w-full h-full object-cover" />
                                        </div>
                                    ) : (
                                        <div className={`${isList ? 'w-16 h-full' : 'h-20 w-full'} flex items-center justify-center shrink-0 transition-opacity group-hover:opacity-90`} style={{ backgroundColor: fullProduct.label_color || '#fbbd05' }}>
                                            <span className="text-black/80 font-bold text-lg tracking-wider drop-shadow-sm">{getInitials(fullProduct.name)}</span>
                                        </div>
                                    )}

                                    {setupMode && (
                                        <div className="absolute top-1 right-1 bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-lg z-10 flex items-center gap-1">
                                            <span>#{slot.index + 1}</span>
                                        </div>
                                    )}

                                    {/* Content info */}
                                    <div className="flex-1 px-4 py-2 flex items-center justify-between w-full min-w-0">
                                        <div className="text-left min-w-0 pr-3">
                                            <span className="text-white font-semibold text-sm leading-snug line-clamp-1 group-hover:text-butterscotch transition-colors block">
                                                {fullProduct.name}
                                            </span>
                                            <span className="text-gray-500 text-xs">
                                                {Boolean(fullProduct.track_stock) ? (
                                                    hasVars 
                                                        ? `${Math.floor(totalVariantStock)} left`
                                                        : (fullProduct.in_stock != null ? `${Math.floor(fullProduct.in_stock)} left` : '')
                                                ) : ''}
                                            </span>
                                        </div>
                                        <div className="text-right shrink-0">
                                            <span className="text-butterscotch font-bold text-sm">
                                                ₱{Number(fullProduct.price || 0).toFixed(2)}
                                            </span>
                                            {isOutOfStock && (
                                                <span className="block text-[10px] font-bold text-red-400 uppercase">Out of Stock</span>
                                            )}
                                        </div>
                                    </div>
                                </button>
                            );
                        } else if (item.type === 'category') {
                            return (
                                <button 
                                    key={slot.index}
                                    {...dragProps}
                                    className={`glass-card flex ${isList ? 'flex-row items-center h-16 min-h-[4rem]' : 'flex-col h-32'} rounded-xl overflow-hidden border transition-all group relative cursor-pointer ${
                                        isBeingDragged ? 'opacity-40 scale-95 border-dashed border-butterscotch' : ''
                                    } ${
                                        isDragTarget ? 'ring-2 ring-butterscotch bg-butterscotch/20 border-butterscotch' : ''
                                    } ${setupMode ? 'border-blue-500 hover:border-blue-400 cursor-grab active:cursor-grabbing' : 'border-white/5 hover:border-white/30'}`}
                                    onClick={() => {
                                        if (setupMode) {
                                            onSlotClick(slot.index);
                                        } else {
                                            setActiveCategoryId(item.reference_id);
                                            setActiveCategoryName(item.name);
                                        }
                                    }}
                                    style={{ backgroundColor: item.color || '#333' }}
                                >
                                    <div className="flex-1 w-full h-full flex items-center justify-between px-5 bg-black/40 hover:bg-black/20 transition-colors">
                                        <div className="flex items-center gap-3">
                                            <span className="w-2.5 h-2.5 rounded-full bg-butterscotch shrink-0"></span>
                                            <span className="text-white font-bold text-sm tracking-wide uppercase drop-shadow-md">
                                                {item.name}
                                            </span>
                                        </div>
                                        <span className="text-xs text-gray-300 font-medium">View Category &rarr;</span>
                                    </div>
                                    {setupMode && (
                                        <div className="absolute top-1 right-1 bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-lg z-10 flex items-center gap-1">
                                            <span>#{slot.index + 1}</span>
                                        </div>
                                    )}
                                </button>
                            );
                        } else if (item.type === 'discount') {
                            return (
                                <button 
                                    key={slot.index}
                                    {...dragProps}
                                    className={`glass-card flex ${isList ? 'flex-row items-center h-16 min-h-[4rem]' : 'flex-col h-32'} rounded-xl overflow-hidden border transition-all group relative cursor-pointer ${
                                        isBeingDragged ? 'opacity-40 scale-95 border-dashed border-butterscotch' : ''
                                    } ${
                                        isDragTarget ? 'ring-2 ring-butterscotch bg-butterscotch/20 border-butterscotch' : ''
                                    } ${setupMode ? 'border-blue-500 hover:border-blue-400 cursor-grab active:cursor-grabbing' : 'border-white/5 hover:border-purple-500/50'}`}
                                    onClick={() => {
                                        if (setupMode) {
                                            onSlotClick(slot.index);
                                        } else {
                                            if (applyDiscount) {
                                                const fullDiscount = { ...item, id: item.reference_id, quantity: 1, price: 0, is_discount: true };
                                                applyDiscount(fullDiscount);
                                            }
                                        }
                                    }}
                                >
                                    <div className={`${isList ? 'w-16 h-full' : 'w-full h-14'} flex items-center justify-center shrink-0 bg-purple-500/20`}>
                                        <span className="text-purple-400 font-bold text-xl">%</span>
                                    </div>
                                    <div className="flex-1 px-4 py-2 flex items-center justify-between w-full">
                                        <span className="text-white font-semibold text-sm group-hover:text-purple-400 transition-colors text-left">
                                            {item.name}
                                        </span>
                                        <span className="text-purple-300 font-mono text-sm font-bold shrink-0">
                                            {item.discount_type === 'percentage' ? `${item.value}% OFF` : `-₱${Number(item.value).toFixed(2)}`}
                                        </span>
                                    </div>
                                    {setupMode && (
                                        <div className="absolute top-1 right-1 bg-blue-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded shadow-lg z-10 flex items-center gap-1">
                                            <span>#{slot.index + 1}</span>
                                        </div>
                                    )}
                                </button>
                            );
                        }
                    }

                    // Empty slot
                    if (setupMode) {
                        return (
                            <button
                                key={slot.index}
                                {...dragProps}
                                onClick={() => onSlotClick(slot.index)}
                                className={`${isList ? 'h-16' : 'h-32'} border-2 border-dashed rounded-xl flex items-center justify-center text-white/20 hover:text-white/50 hover:border-white/30 hover:bg-white/5 transition-all gap-2 text-xs font-semibold cursor-pointer ${
                                    isDragTarget ? 'border-butterscotch bg-butterscotch/20 text-butterscotch ring-2 ring-butterscotch/50' : 'border-white/10'
                                }`}
                            >
                                <Plus size={isList ? 20 : 32} className="pointer-events-none" />
                                {isList && <span className="pointer-events-none">Slot #{slot.index + 1} (Empty)</span>}
                            </button>
                        );
                    }

                    // In grid view we keep invisible slots for grid stability, in list view we don't render them
                    return isList ? null : <div key={slot.index} className="h-32 rounded-lg invisible"></div>;
                })}

                {visibleSlots.length === 0 && !setupMode && (
                    <div className="text-center py-16 text-gray-500 flex flex-col items-center justify-center gap-2">
                        <p className="text-base font-medium text-gray-400">No items on this page</p>
                        <p className="text-xs text-gray-600">Switch to Setup Mode (or long press) to add items</p>
                    </div>
                )}
            </div>
        );
    }

    // 3. Default "All Items" view
    const isList = homeLayout === 'list';
    return (
        <div 
            className={isList ? "flex flex-col gap-2 p-2 sm:p-4 h-full pb-24 md:pb-20 overflow-y-auto custom-scrollbar" : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2 sm:gap-3 p-2 sm:p-4 h-full pb-24 md:pb-20 overflow-y-auto custom-scrollbar"}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleTouchStart}
            onMouseUp={handleTouchEnd}
            onMouseLeave={handleTouchEnd}
        >
            {products.length > 0 ? products.map(renderProductCard) : (
                <div className="col-span-full text-center py-10 text-gray-500">No products found</div>
            )}
        </div>
    );
}
