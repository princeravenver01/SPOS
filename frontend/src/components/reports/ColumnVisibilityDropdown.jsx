import React, { useState, useEffect, useRef } from 'react';
import { Columns, Check, RotateCcw } from 'lucide-react';

/**
 * Column Visibility Dropdown Component
 * 
 * @param {Array<{key: string, label: string, visible: boolean, disabled?: boolean}>} columns
 * @param {(newColumns: Array<{key: string, label: string, visible: boolean}>) => void} onChange
 */
export default function ColumnVisibilityDropdown({ columns, onChange, defaultColumns }) {
    const [isOpen, setIsOpen] = useState(false);
    const dropdownRef = useRef(null);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsOpen(false);
            }
        };

        if (isOpen) {
            document.addEventListener('mousedown', handleClickOutside);
        }
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [isOpen]);

    const toggleColumn = (key) => {
        const updated = columns.map(c => {
            if (c.key === key) {
                // Prevent unchecking if it's the last visible column
                const visibleCount = columns.filter(col => col.visible).length;
                if (c.visible && visibleCount <= 1) {
                    return c;
                }
                return { ...c, visible: !c.visible };
            }
            return c;
        });
        onChange(updated);
    };

    const resetToDefaults = () => {
        if (defaultColumns) {
            onChange(defaultColumns);
        } else {
            onChange(columns.map(c => ({ ...c, visible: true })));
        }
    };

    return (
        <div className="relative" ref={dropdownRef}>
            <button
                type="button"
                onClick={() => setIsOpen(!isOpen)}
                className={`p-1.5 rounded-lg border transition-all cursor-pointer flex items-center justify-center ${
                    isOpen 
                        ? 'bg-butterscotch/20 border-butterscotch text-butterscotch shadow-md shadow-butterscotch/10' 
                        : 'border-white/10 text-gray-400 hover:text-white hover:bg-white/10'
                }`}
                title="Configure Columns"
            >
                <Columns size={18} />
            </button>

            {isOpen && (
                <div className="absolute right-0 mt-2 w-64 bg-[#1e2024] border border-white/15 rounded-2xl shadow-2xl z-50 p-3 animate-fade-in text-xs select-none">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/10">
                        <span className="font-bold text-white uppercase tracking-wider text-[11px]">
                            Customize Columns
                        </span>
                        <button
                            type="button"
                            onClick={resetToDefaults}
                            className="text-gray-400 hover:text-butterscotch flex items-center gap-1 text-[10px] font-semibold transition-colors cursor-pointer"
                            title="Reset all columns"
                        >
                            <RotateCcw size={11} /> Reset
                        </button>
                    </div>

                    <div className="space-y-1 max-h-64 overflow-y-auto custom-scrollbar pr-1">
                        {columns.map(col => {
                            const isLocked = col.disabled || false;
                            return (
                                <button
                                    key={col.key}
                                    type="button"
                                    onClick={() => !isLocked && toggleColumn(col.key)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl transition-all cursor-pointer text-left ${
                                        col.visible 
                                            ? 'bg-white/10 text-white font-medium' 
                                            : 'text-gray-400 hover:bg-white/5 hover:text-gray-300'
                                    } ${isLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                                >
                                    <span className="truncate">{col.label}</span>
                                    <div className={`w-4 h-4 rounded-md flex items-center justify-center border transition-all ${
                                        col.visible 
                                            ? 'bg-butterscotch border-butterscotch text-charcoal-dark font-black' 
                                            : 'border-white/20 bg-transparent'
                                    }`}>
                                        {col.visible && <Check size={11} strokeWidth={3} />}
                                    </div>
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}
