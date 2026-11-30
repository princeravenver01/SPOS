import React, { useState, useEffect, useRef } from 'react';
import { RefreshCw, ArrowDown } from 'lucide-react';

export default function PullToRefresh({ children, onRefresh }) {
    const [pullY, setPullY] = useState(0);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const startY = useRef(0);
    const isPulling = useRef(false);
    const threshold = 70;

    useEffect(() => {
        const handleTouchStart = (e) => {
            // Find if touch started inside a scrolled element
            const scrollParent = e.target.closest('.overflow-y-auto, .overflow-auto');
            const isAtTop = (!scrollParent || scrollParent.scrollTop <= 5) && (window.scrollY <= 5);
            if (isAtTop && !isRefreshing) {
                startY.current = e.touches[0].clientY;
                isPulling.current = true;
            } else {
                isPulling.current = false;
            }
        };

        const handleTouchMove = (e) => {
            if (!isPulling.current || isRefreshing) return;
            const scrollParent = e.target.closest('.overflow-y-auto, .overflow-auto');
            if (scrollParent && scrollParent.scrollTop > 5) {
                isPulling.current = false;
                setPullY(0);
                return;
            }

            const currentY = e.touches[0].clientY;
            const deltaY = currentY - startY.current;

            if (deltaY > 0 && window.scrollY <= 5) {
                // Apply logarithmic resistance so it feels native (iOS/Android physics)
                const dampening = Math.min(100, deltaY * 0.42);
                setPullY(dampening);
                if (dampening > 15 && e.cancelable) {
                    e.preventDefault();
                }
            } else {
                setPullY(0);
                isPulling.current = false;
            }
        };

        const handleTouchEnd = async () => {
            if (!isPulling.current || isRefreshing) return;
            isPulling.current = false;

            if (pullY >= threshold) {
                setIsRefreshing(true);
                setPullY(50); // Hold at active refresh height
                try {
                    if (typeof onRefresh === 'function') {
                        await onRefresh();
                    } else {
                        window.location.reload();
                        return;
                    }
                } catch (err) {
                    console.error('Pull to refresh error:', err);
                } finally {
                    setTimeout(() => {
                        setIsRefreshing(false);
                        setPullY(0);
                    }, 500);
                }
            } else {
                setPullY(0);
            }
        };

        window.addEventListener('touchstart', handleTouchStart, { passive: true });
        window.addEventListener('touchmove', handleTouchMove, { passive: false });
        window.addEventListener('touchend', handleTouchEnd, { passive: true });

        return () => {
            window.removeEventListener('touchstart', handleTouchStart);
            window.removeEventListener('touchmove', handleTouchMove);
            window.removeEventListener('touchend', handleTouchEnd);
        };
    }, [pullY, isRefreshing, onRefresh]);

    const progress = Math.min(1, pullY / threshold);

    return (
        <div className="relative w-full h-full flex flex-col overflow-hidden">
            {/* Pull to refresh visual indicator badge */}
            {(pullY > 0 || isRefreshing) && (
                <div 
                    className="absolute top-0 left-0 right-0 flex items-center justify-center z-[999] pointer-events-none transition-transform duration-100"
                    style={{ transform: `translateY(${Math.max(10, pullY - 30)}px)` }}
                >
                    <div className="bg-[#1e2023] border border-butterscotch/40 shadow-[0_8px_30px_rgba(251,189,5,0.25)] px-4 py-2 rounded-full flex items-center gap-2.5 text-xs font-bold text-white backdrop-blur-md animate-fade-in">
                        <div 
                            className={`w-6 h-6 rounded-full bg-butterscotch/20 text-butterscotch flex items-center justify-center ${
                                isRefreshing ? 'animate-spin' : ''
                            }`}
                            style={{ transform: !isRefreshing ? `rotate(${progress * 180}deg)` : undefined }}
                        >
                            {isRefreshing ? <RefreshCw size={14} /> : <ArrowDown size={14} />}
                        </div>
                        <span className="tracking-wide">
                            {isRefreshing 
                                ? 'Refreshing POS...' 
                                : pullY >= threshold 
                                    ? 'Release to reload' 
                                    : 'Pull down to reload'}
                        </span>
                    </div>
                </div>
            )}

            <div 
                className="flex-1 w-full h-full flex flex-col overflow-hidden transition-transform duration-150"
                style={{ transform: isRefreshing ? 'translateY(40px)' : pullY > 0 ? `translateY(${pullY * 0.4}px)` : undefined }}
            >
                {children}
            </div>
        </div>
    );
}
