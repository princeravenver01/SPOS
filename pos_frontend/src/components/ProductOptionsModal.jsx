import React, { useState, useEffect } from 'react';
import { X, Minus, Plus } from 'lucide-react';

export default function ProductOptionsModal({
    isOpen,
    product,
    availableDiscounts = [],
    initialItem = null,
    isEdit = false,
    onClose,
    onAddToCart
}) {
    // Detect presence of variants & modifiers
    const variants = product?.hasVariants && Array.isArray(product?.generatedVariants) ? product.generatedVariants : [];
    const hasVariants = variants.length > 0;

    const modifierGroups = Array.isArray(product?.modifiers) ? product.modifiers : [];
    const hasModifiers = modifierGroups.length > 0;

    // Build initial selection state (optionally restored from an existing cart item)
    const buildInitialState = (prod, existing) => {
        const vList = prod?.hasVariants && Array.isArray(prod?.generatedVariants) ? prod.generatedVariants : [];
        const mGroups = Array.isArray(prod?.modifiers) ? prod.modifiers : [];

        let variant = vList.length > 0 ? vList[0] : null;
        if (existing && existing.variant_id) {
            variant = vList.find(v => String(v.id) === String(existing.variant_id)) || variant;
        }

        const mods = {};
        mGroups.forEach(grp => {
            mods[grp.id] = [];
            if (existing && Array.isArray(existing.selected_modifiers)) {
                (grp.options || []).forEach(opt => {
                    if (existing.selected_modifiers.some(sm => String(sm.id) === String(opt.id))) {
                        mods[grp.id].push(opt);
                    }
                });
            }
        });

        return {
            variant,
            mods,
            qty: existing ? (parseInt(existing.quantity) || 1) : 1,
            comment: existing ? (existing.comment || '') : ''
        };
    };

    // State
    const [selectedVariant, setSelectedVariant] = useState(() => buildInitialState(product, initialItem).variant);
    const [selectedOptions, setSelectedOptions] = useState(() => buildInitialState(product, initialItem).mods);
    const [quantity, setQuantity] = useState(() => buildInitialState(product, initialItem).qty);
    const [comment, setComment] = useState(() => buildInitialState(product, initialItem).comment);
    const [enabledDiscounts, setEnabledDiscounts] = useState({});

    // Reset or update state whenever product / edited item changes
    useEffect(() => {
        if (product) {
            const init = buildInitialState(product, initialItem);
            setSelectedVariant(init.variant);
            setSelectedOptions(init.mods);
            setQuantity(init.qty);
            setComment(init.comment);
            setEnabledDiscounts({});
        }
    }, [product, initialItem]);

    if (!isOpen || !product) return null;


    // Handle variant selection
    const handleSelectVariant = (v) => {
        setSelectedVariant(v);
    };

    // Handle modifier option toggle
    const handleToggleOption = (groupId, option, maxSelections = 1) => {
        setSelectedOptions(prev => {
            const currentList = prev[groupId] || [];
            const isAlreadySelected = currentList.some(opt => opt.id === option.id);

            if (isAlreadySelected) {
                // Deselect
                return {
                    ...prev,
                    [groupId]: currentList.filter(opt => opt.id !== option.id)
                };
            } else {
                // Select
                if (maxSelections === 1) {
                    return {
                        ...prev,
                        [groupId]: [option]
                    };
                } else {
                    if (maxSelections && currentList.length >= maxSelections) {
                        return prev;
                    }
                    return {
                        ...prev,
                        [groupId]: [...currentList, option]
                    };
                }
            }
        });
    };

    // Calculate current item base price
    const basePrice = selectedVariant
        ? parseFloat(selectedVariant.price || 0)
        : parseFloat(product.price || 0);

    // Calculate modifiers total added price
    let modifiersExtraTotal = 0;
    const allSelectedModifiersFlat = [];
    Object.values(selectedOptions).forEach(opts => {
        opts.forEach(opt => {
            const optPrice = parseFloat(opt.price || 0);
            modifiersExtraTotal += optPrice;
            allSelectedModifiersFlat.push(opt);
        });
    });

    const unitPrice = basePrice + modifiersExtraTotal;

    // Handle Add button click
    const handleAdd = () => {

        const customizedItem = {
            ...product,
            cartItemId: (isEdit && initialItem?.cartItemId) ? initialItem.cartItemId : `${product.id}-${selectedVariant ? selectedVariant.id : 'novar'}-${allSelectedModifiersFlat.map(m => m.id).sort().join('-')}-${Date.now()}`,
            variant_id: selectedVariant ? selectedVariant.id : null,
            variant_name: selectedVariant ? selectedVariant.name : null,
            price: unitPrice,
            base_price: basePrice,
            quantity: Math.max(1, parseInt(quantity) || 1),
            comment: comment.trim() || undefined,
            selected_modifiers: allSelectedModifiersFlat
        };

        onAddToCart(customizedItem);
        onClose();
    };

    return (
        <div 
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-[2px] p-2 sm:p-4 animate-fade-in"
            onClick={onClose}
        >
            <div 
                className="bg-[#2f2f2f] rounded-none w-full max-w-[620px] max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-slide-up text-white font-sans border-0"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="h-14 px-4 flex items-center justify-between shrink-0 bg-[#2f2f2f] border-b border-[#3d3d3d]">
                    <div className="flex items-center gap-4">
                        <button 
                            type="button"
                            onClick={onClose}
                            className="text-gray-400 hover:text-white transition-colors p-1"
                        >
                            <X size={20} />
                        </button>
                        <h2 className="text-base font-normal tracking-tight text-white flex items-center gap-1.5">
                            <span className="font-medium">{product.name}</span>
                            <span className="font-medium">₱{unitPrice.toFixed(2)}</span>
                        </h2>
                    </div>

                    <button 
                        type="button"
                        onClick={handleAdd}
                        className="text-[#fbbd05] hover:text-[#ffd34d] font-medium tracking-wide uppercase text-xs px-2 py-1 transition-colors"
                    >
                        {isEdit ? 'SAVE' : 'ADD'}
                    </button>
                </div>

                {/* Scrollable Content */}
                <div className="flex-1 overflow-y-auto custom-scrollbar px-5 py-4 space-y-5 bg-[#2f2f2f]">
                    {/* 1. VARIANTS SECTION */}
                    {hasVariants && (
                        <div>
                            <label className="block text-[#fbbd05] text-xs font-normal mb-2.5">
                                Variant
                            </label>
                            <div className="grid grid-cols-2 gap-2.5">
                                {variants.map(v => {
                                    const isSelected = selectedVariant?.id === v.id;
                                    const variantStock = parseFloat(v.stock || 0);
                                    const isVarOutOfStock = Boolean(product?.track_stock) && variantStock <= 0;
                                    return (
                                        <button
                                            key={v.id}
                                            type="button"
                                            onClick={() => !isVarOutOfStock && handleSelectVariant(v)}
                                            disabled={isVarOutOfStock}
                                            className={`flex items-center justify-between px-3.5 py-3 rounded text-left transition-colors border ${
                                                isVarOutOfStock 
                                                    ? 'bg-[#252525] border-red-500/20 text-gray-500 opacity-50 cursor-not-allowed'
                                                    : isSelected 
                                                        ? 'bg-[#fbbd05]/15 border-[#fbbd05] text-white' 
                                                        : 'bg-[#303030] border-[#454545] text-white hover:bg-[#363636]'
                                            }`}
                                        >
                                            <div className="flex flex-col min-w-0 mr-2">
                                                <span className="text-xs font-normal truncate">{v.name}</span>
                                                {Boolean(product?.track_stock) && (
                                                    <span className={`text-[10px] ${isVarOutOfStock ? 'text-red-400' : 'text-gray-400'}`}>
                                                        {isVarOutOfStock ? 'Out of stock' : `${Math.floor(variantStock)} in stock`}
                                                    </span>
                                                )}
                                            </div>
                                            <span className="text-xs font-normal shrink-0">₱{parseFloat(v.price || 0).toFixed(2)}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* 2. MODIFIERS SECTION */}
                    {hasModifiers && modifierGroups.map(group => {
                        const maxSelections = group.max_selections || 1;
                        const groupSelected = selectedOptions[group.id] || [];

                        return (
                            <div key={group.id}>
                                <div className="flex items-center justify-between mb-2.5">
                                    <label className="text-[#fbbd05] text-xs font-normal">
                                        {group.name}
                                    </label>
                                    {group.is_required && (
                                        <span className="text-[10px] text-amber-400 uppercase tracking-wider font-medium">
                                            Required
                                        </span>
                                    )}
                                </div>
                                <div className="grid grid-cols-2 gap-2.5">
                                    {(group.options || []).map(opt => {
                                        const isSelected = groupSelected.some(o => o.id === opt.id);
                                        const optPrice = parseFloat(opt.price || 0);

                                        return (
                                            <button
                                                key={opt.id}
                                                type="button"
                                                onClick={() => handleToggleOption(group.id, opt, maxSelections)}
                                                className={`flex items-center justify-between px-3.5 py-3 rounded text-left transition-colors border ${
                                                    isSelected 
                                                        ? 'bg-[#fbbd05]/15 border-[#fbbd05] text-white' 
                                                        : 'bg-[#303030] border-[#454545] text-white hover:bg-[#363636]'
                                                }`}
                                            >
                                                <span className="text-xs font-normal truncate mr-2">{opt.name}</span>
                                                <span className="text-xs font-normal shrink-0">
                                                    ₱{optPrice.toFixed(2)}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}

                    {/* 3. QUANTITY SECTION */}
                    <div>
                        <label className="block text-[#fbbd05] text-xs font-normal mb-2.5">
                            Quantity
                        </label>
                        <div className="flex items-center justify-between gap-4 pb-2 border-b border-[#4d4d4d]">
                            <button
                                type="button"
                                onClick={() => setQuantity(prev => Math.max(1, prev - 1))}
                                className="w-10 h-10 rounded bg-[#424242] hover:bg-[#4d4d4d] text-gray-300 hover:text-white flex items-center justify-center border border-[#4d4d4d] transition-colors"
                            >
                                <Minus size={16} />
                            </button>

                            <input
                                type="number"
                                min="1"
                                value={quantity}
                                onChange={e => {
                                    const val = parseInt(e.target.value);
                                    setQuantity(isNaN(val) || val < 1 ? 1 : val);
                                }}
                                style={{ color: '#ffffff', caretColor: '#ffffff' }}
                                className="flex-1 bg-transparent !text-white text-center text-sm font-normal focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            />

                            <button
                                type="button"
                                onClick={() => setQuantity(prev => prev + 1)}
                                className="w-10 h-10 rounded bg-[#424242] hover:bg-[#4d4d4d] text-gray-300 hover:text-white flex items-center justify-center border border-[#4d4d4d] transition-colors"
                            >
                                <Plus size={16} />
                            </button>
                        </div>
                    </div>

                    {/* 4. COMMENT SECTION */}
                    <div>
                        <label className="block text-[#fbbd05] text-xs font-normal mb-1.5">
                            Notes
                        </label>
                        <input
                            type="text"
                            value={comment}
                            onChange={e => setComment(e.target.value)}
                            placeholder="Enter notes"
                            className="w-full bg-transparent border-b border-[#4d4d4d] pb-2 text-white text-xs placeholder-gray-500 focus:outline-none focus:border-[#fbbd05] transition-colors"
                        />
                    </div>


                    {/* 6. DESCRIPTION SECTION */}
                    {product.description && (
                        <div>
                            <label className="block text-[#fbbd05] text-xs font-normal mb-1">
                                Description
                            </label>
                            <p className="text-gray-300 text-xs whitespace-pre-wrap leading-relaxed">
                                {product.description}
                            </p>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
