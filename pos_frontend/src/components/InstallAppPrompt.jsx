import React, { useState, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { 
    Download, 
    Share, 
    MoreVertical, 
    PlusSquare, 
    X, 
    Smartphone, 
    Tablet, 
    CheckCircle, 
    Sparkles, 
    ExternalLink 
} from 'lucide-react';

export default function InstallAppPrompt() {
    const isNativeApp = Capacitor.isNativePlatform();
    const [deferredPrompt, setDeferredPrompt] = useState(null);
    const [isOpen, setIsOpen] = useState(false);
    const [deviceType, setDeviceType] = useState(null); // 'android', 'ios', 'other_mobile'
    const [isStandalone, setIsStandalone] = useState(false);
    const [isDismissedTemporarily, setIsDismissedTemporarily] = useState(false);

    useEffect(() => {
        if (isNativeApp) return undefined;

        // 1. Check if already running in standalone/installed PWA mode
        const checkStandalone = () => {
            const isWindowStandalone = window.matchMedia('(display-mode: standalone)').matches 
                || window.navigator.standalone === true 
                || document.referrer.includes('android-app://');
            return !!isWindowStandalone;
        };

        if (checkStandalone()) {
            setIsStandalone(true);
            return;
        }

        // 2. Detect mobile/tablet device or tablet screen width
        const ua = navigator.userAgent || navigator.vendor || window.opera || '';
        const isMobileUA = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i.test(ua);
        const isIPadOS = (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
        const hasTouch = ('ontouchstart' in window || navigator.maxTouchPoints > 0);
        const isSmallScreen = window.innerWidth <= 1024;
        const isTabletOrPhone = isMobileUA || isIPadOS || (isSmallScreen && (hasTouch || window.location.search.includes('mobile=1') || true));

        if (!isTabletOrPhone) {
            // Not a phone/tablet, do not prompt
            return;
        }

        if (/iphone|ipad|ipod/i.test(ua) || isIPadOS) {
            setDeviceType('ios');
        } else if (/android/i.test(ua)) {
            setDeviceType('android');
        } else {
            // Default to Android/Chrome instructions for standard tablets/touch devices
            setDeviceType('android');
        }

        // 3. Check dismissed cache (e.g. dismissed within the last 12 hours)
        const dismissedAt = localStorage.getItem('spos_install_prompt_dismissed');
        if (dismissedAt) {
            const diffHours = (Date.now() - parseInt(dismissedAt, 10)) / (1000 * 60 * 60);
            if (diffHours < 12) {
                return;
            }
        }

        // 4. Capture native beforeinstallprompt (Android / Chrome)
        const handleBeforeInstallPrompt = (e) => {
            e.preventDefault();
            setDeferredPrompt(e);
            setIsOpen(true);
        };

        window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

        // On mobile browsers where beforeinstallprompt may not fire immediately or on iOS Safari,
        // show the recommendation modal after a brief 1.5s delay
        const timer = setTimeout(() => {
            setIsOpen(true);
        }, 1500);

        return () => {
            window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
            clearTimeout(timer);
        };
    }, [isNativeApp]);

    const handleInstallClick = async () => {
        if (deferredPrompt) {
            deferredPrompt.prompt();
            const { outcome } = await deferredPrompt.userChoice;
            if (outcome === 'accepted') {
                setIsOpen(false);
            }
            setDeferredPrompt(null);
        }
    };

    const handleDismiss = (temporaryOnly = false) => {
        setIsOpen(false);
        if (!temporaryOnly) {
            // Dismiss for 12 hours
            localStorage.setItem('spos_install_prompt_dismissed', String(Date.now()));
        } else {
            setIsDismissedTemporarily(true);
        }
    };

    if (isNativeApp || isStandalone || !isOpen) {
        return null;
    }

    return (
        <div className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3 sm:p-5 animate-fade-in select-none">
            <div 
                className="bg-[#1c1e22] border border-butterscotch/30 rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.8)] relative flex flex-col gap-4 sm:gap-5 animate-fade-in-up"
                onClick={e => e.stopPropagation()}
            >
                {/* Close / Dismiss button */}
                <button 
                    onClick={() => handleDismiss(false)}
                    className="absolute top-4 right-4 p-2 rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors cursor-pointer"
                    aria-label="Close"
                >
                    <X size={18} />
                </button>

                {/* Header with App Logo and Badges */}
                <div className="flex items-center gap-4 pr-8">
                    <div className="relative">
                        <img 
                            src={`${import.meta.env.BASE_URL}logo.png`} 
                            alt="Silingan POS" 
                            className="w-16 h-16 rounded-2xl object-cover shadow-xl border border-white/10 p-1 bg-[#121316]"
                            onError={(e) => {
                                e.target.style.display = 'none';
                                e.target.nextSibling.style.display = 'flex';
                            }}
                        />
                        <div className="hidden w-16 h-16 rounded-2xl bg-butterscotch/20 border border-butterscotch/40 text-butterscotch items-center justify-center font-black text-xl shadow-xl">
                            POS
                        </div>
                        <span className="absolute -bottom-1 -right-1 bg-emerald-500 text-charcoal-dark p-0.5 rounded-full ring-2 ring-[#1c1e22]">
                            <Sparkles size={12} className="text-black" />
                        </span>
                    </div>

                    <div>
                        <div className="flex items-center gap-2">
                            <h2 className="text-base font-black uppercase text-white tracking-wide">
                                Silingan POS
                            </h2>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-butterscotch/20 text-butterscotch border border-butterscotch/30">
                                Recommended
                            </span>
                        </div>
                        <p className="text-xs text-gray-300 font-medium mt-0.5">
                            Install app for the best tablet & cashier experience
                        </p>
                    </div>
                </div>

                {/* Benefits Pills */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-gray-300">
                    <div className="flex items-center gap-1.5 p-2 rounded-xl bg-white/5 border border-white/5">
                        <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                        <span>Full-Screen POS (No browser bars)</span>
                    </div>
                    <div className="flex items-center gap-1.5 p-2 rounded-xl bg-white/5 border border-white/5">
                        <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                        <span>Instant 1-Tap Home Screen launch</span>
                    </div>
                    <div className="flex items-center gap-1.5 p-2 rounded-xl bg-white/5 border border-white/5">
                        <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                        <span>Faster response & touch gestures</span>
                    </div>
                    <div className="flex items-center gap-1.5 p-2 rounded-xl bg-white/5 border border-white/5">
                        <CheckCircle size={13} className="text-emerald-400 shrink-0" />
                        <span>Reliable local Wi-Fi offline buffer</span>
                    </div>
                </div>

                {/* Step-by-Step Instructions based on OS */}
                <div className="p-3.5 rounded-2xl bg-black/40 border border-white/10 text-xs text-gray-300 space-y-2">
                    <div className="text-[10px] font-bold uppercase tracking-widest text-butterscotch flex items-center justify-between">
                        <span>How to save as app:</span>
                        <span className="text-gray-400 font-normal">
                            {deviceType === 'ios' ? 'Safari / iPadOS' : 'Chrome / Android'}
                        </span>
                    </div>

                    {deviceType === 'ios' ? (
                        <div className="space-y-2 pt-1 text-[12px]">
                            <div className="flex items-start gap-2.5">
                                <span className="w-5 h-5 rounded-full bg-butterscotch text-black font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                    1
                                </span>
                                <div>
                                    Tap the <span className="text-white font-bold inline-flex items-center gap-1 bg-white/10 px-1.5 py-0.5 rounded"><Share size={12} /> Share</span> button at the bottom/top of Safari.
                                </div>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <span className="w-5 h-5 rounded-full bg-butterscotch text-black font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                    2
                                </span>
                                <div>
                                    Scroll down and select <span className="text-butterscotch font-bold inline-flex items-center gap-1 bg-butterscotch/15 px-1.5 py-0.5 rounded"><PlusSquare size={12} /> Add to Home Screen</span>.
                                </div>
                            </div>
                            <div className="flex items-start gap-2.5">
                                <span className="w-5 h-5 rounded-full bg-butterscotch text-black font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                    3
                                </span>
                                <div>
                                    Tap <span className="text-white font-bold">Add</span> in the top right to launch full-screen.
                                </div>
                            </div>
                        </div>
                    ) : (
                        <div className="space-y-2 pt-1 text-[12px]">
                            {deferredPrompt ? (
                                <p className="text-gray-200">
                                    Tap the button below to install directly to your device home screen with 1 tap.
                                </p>
                            ) : (
                                <>
                                    <div className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-butterscotch text-black font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                            1
                                        </span>
                                        <div>
                                            Tap the browser menu <span className="text-white font-bold inline-flex items-center gap-1 bg-white/10 px-1.5 py-0.5 rounded"><MoreVertical size={12} /> 3 dots</span> in Chrome.
                                        </div>
                                    </div>
                                    <div className="flex items-start gap-2.5">
                                        <span className="w-5 h-5 rounded-full bg-butterscotch text-black font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5">
                                            2
                                        </span>
                                        <div>
                                            Select <span className="text-butterscotch font-bold inline-flex items-center gap-1 bg-butterscotch/15 px-1.5 py-0.5 rounded"><Download size={12} /> Install app</span> or <span className="text-white font-bold">Add to Home screen</span>.
                                        </div>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Actions */}
                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                    {deferredPrompt ? (
                        <button
                            onClick={handleInstallClick}
                            className="flex-1 py-3 px-4 rounded-xl bg-butterscotch hover:bg-[#e5aa00] text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-butterscotch/20 transition-all cursor-pointer active:scale-95"
                        >
                            <Download size={16} />
                            Install POS App Now
                        </button>
                    ) : (
                        <button
                            onClick={() => handleDismiss(false)}
                            className="flex-1 py-3 px-4 rounded-xl bg-butterscotch hover:bg-[#e5aa00] text-black font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-butterscotch/20 transition-all cursor-pointer active:scale-95"
                        >
                            <CheckCircle size={16} />
                            Got It, I'll Add It
                        </button>
                    )}
                    <button
                        onClick={() => handleDismiss(true)}
                        className="py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer text-center"
                    >
                        Maybe Later
                    </button>
                </div>
            </div>
        </div>
    );
}
