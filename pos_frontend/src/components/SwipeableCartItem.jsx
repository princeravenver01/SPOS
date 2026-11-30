import React, { useState, useRef } from 'react';
import { Trash2 } from 'lucide-react';

export default function SwipeableCartItem({ item, onEdit, onRemove }) {
    const [translateX, setTranslateX] = useState(0);
    const [isSwiping, setIsSwiping] = useState(false);
    const startXRef = useRef(0);
    const currentXRef = useRef(0);
    const itemRef = useRef(null);

    // Touch handlers for mobile/tablet
    const handleTouchStart = (e) => {
        startXRef.current = e.touches[0].clientX;
        currentXRef.current = e.touches[0].clientX;
        setIsSwiping(true);
    };

    const handleTouchMove = (e) => {
        if (!isSwiping) return;
        currentXRef.current = e.touches[0].clientX;
        const diff = currentXRef.current - startXRef.current;
        // Only allow swiping left
        if (diff < 0) {
            setTranslateX(Math.max(diff, -100));
        } else {
            setTranslateX(0);
        }
    };

    const handleTouchEnd = () => {
        setIsSwiping(false);
        // If swiped far enough left, snap open or delete
        if (translateX < -70) {
            setTranslateX(-80); // Reveal delete action
        } else {
            setTranslateX(0); // Snap back
        }
    };

    // Mouse handlers for desktop testing
    const handleMouseDown = (e) => {
        startXRef.current = e.clientX;
        currentXRef.current = e.clientX;
        setIsSwiping(true);

        const handleMouseMove = (moveEvent) => {
            currentXRef.current = moveEvent.clientX;
            const diff = currentXRef.current - startXRef.current;
            if (diff < 0) {
                setTranslateX(Math.max(diff, -100));
            } else {
                setTranslateX(0);
            }
        };

        const handleMouseUp = () => {
            setIsSwiping(false);
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
            if (currentXRef.current - startXRef.current < -60) {
                setTranslateX(-80);
            } else {
                setTranslateX(0);
            }
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    };

    return (
        <div className="relative overflow-hidden rounded group select-none">
            {/* Background Delete Action Button (iOS style) */}
            <div 
                onClick={(e) => {
                    e.stopPropagation();
                    onRemove(item.id);
                }}
                className="absolute inset-y-0 right-0 w-20 bg-red-600 hover:bg-red-700 flex flex-col items-center justify-center text-white cursor-pointer transition-colors z-0"
            >
                <Trash2 size={20} />
                <span className="text-[10px] font-bold uppercase tracking-wider mt-1">Delete</span>
            </div>

            {/* Front Card Item */}
            <div 
                ref={itemRef}
                style={{ 
                    transform: `translateX(${translateX}px)`,
                    transition: isSwiping ? 'none' : 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)'
                }}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onMouseDown={handleMouseDown}
                onClick={(e) => {
                    if (translateX < -20) {
                        e.stopPropagation();
                        setTranslateX(0);
                        return;
                    }
                    onEdit();
                }}
                className="relative z-10 bg-[#252528] hover:bg-[#2c2c30] p-3 rounded transition-colors cursor-pointer border border-white/5 shadow-sm"
            >
                <div className="flex justify-between items-start mb-1">
                    <div className="min-w-0 pr-2">
                        <span className="text-gray-200 font-medium text-sm leading-snug">{item.name}</span>
                        {item.variant_name && (
                            <span className="block text-xs text-butterscotch font-medium">({item.variant_name})</span>
                        )}
                        {item.selected_modifiers && item.selected_modifiers.length > 0 && (
                            <div className="text-[11px] text-gray-400 mt-0.5 space-y-0.5">
                                {item.selected_modifiers.map((mod, idx) => (
                                    <div key={idx} className="flex items-center gap-1">
                                        <span className="text-gray-500">+</span>
                                        <span>{mod.name}</span>
                                        {parseFloat(mod.price || 0) > 0 && (
                                            <span className="text-gray-500">₱{parseFloat(mod.price).toFixed(2)}</span>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                    <span className="text-white font-semibold text-sm shrink-0">₱{(item.price * item.quantity).toFixed(2)}</span>
                </div>
                <div className="flex justify-between items-center text-xs mt-1">
                    <div>
                        <span className="text-gray-400">₱{Number(item.price).toFixed(2)} / ea</span>
                        <span className="text-gray-500 ml-2">× {item.quantity}</span>
                    </div>
                    {/* Visual drag/swipe indicator */}
                    <span className="text-[10px] text-gray-500 opacity-60">← swipe</span>
                </div>
                {item.comment && (
                    <p className="text-xs text-butterscotch/70 mt-1 italic">💬 {item.comment}</p>
                )}
            </div>
        </div>
    );
}
