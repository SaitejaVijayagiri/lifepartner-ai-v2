'use client';

import { useRef } from 'react';
import { X } from 'lucide-react';
import { formatLocationString } from '@/lib/utils';

export const safeDisplayValue = (val: any): string => {
    if (val === null || val === undefined) return "-";
    if (typeof val === 'string') return val.trim() || "-";
    if (typeof val === 'number') return String(val);
    if (typeof val === 'boolean') return val ? "Yes" : "No";
    if (typeof val === 'object') {
        if (Array.isArray(val)) return val.map(safeDisplayValue).filter(Boolean).join(', ') || "-";
        if (val.city || val.state || val.country) {
            return formatLocationString(val) || "-";
        }
        if (val.name || val.title || val.profession || val.label) {
            return String(val.name || val.title || val.profession || val.label);
        }
        try {
            return Object.values(val).filter(v => typeof v !== 'object').join(', ') || "-";
        } catch (_) {
            return "-";
        }
    }
    return String(val);
};

export const InfoCard = ({ label, value, icon }: any) => (
    <div className="bg-gray-50 dark:bg-gray-800/50 p-3 rounded-xl border border-gray-100 dark:border-gray-700/50 min-w-0">
        <div className="text-[10px] uppercase font-bold text-gray-400 dark:text-gray-500 mb-1 truncate">{label}</div>
        <div className="font-semibold text-gray-900 dark:text-gray-100 text-sm flex items-center gap-1 break-words min-w-0">
            {icon && <span className="shrink-0">{icon}</span>} <span className="min-w-0 break-words">{safeDisplayValue(value)}</span>
        </div>
    </div>
);

export const InfoRow = ({ label, value, highlight, premiumUnlocked }: any) => (
    <div className="flex justify-between items-center gap-3 py-2 border-b border-slate-200 dark:border-slate-800/50 last:border-0">
        <span className="text-gray-500 dark:text-gray-400 text-sm shrink-0">{label}</span>
        <div className="flex items-center gap-2 min-w-0 justify-end text-right">
            <span className={`font-medium text-sm break-words ${highlight ? 'text-green-700 dark:text-green-400 font-bold' : 'text-gray-900 dark:text-gray-100'}`}>{safeDisplayValue(value)}</span>
            {premiumUnlocked && <span className="text-[10px] bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-1.5 py-0.5 rounded font-bold border border-amber-200 dark:border-amber-800/50 shrink-0">💎</span>}
        </div>
    </div>
);

export const ContactRow = ({ icon, label, value }: any) => (
    <div className="flex items-center gap-4 bg-white dark:bg-gray-800 p-3 rounded-xl border border-green-100/50 dark:border-green-800/30 shadow-sm min-w-0">
        <div className="w-10 h-10 shrink-0 bg-green-50 dark:bg-green-900/30 rounded-full flex items-center justify-center text-xl">{icon}</div>
        <div className="min-w-0 flex-1">
            <div className="text-[10px] text-green-800 dark:text-green-400 font-bold uppercase tracking-wider">{label}</div>
            <div className="text-gray-900 dark:text-gray-100 font-mono font-medium text-sm break-all">{safeDisplayValue(value)}</div>
        </div>
    </div>
);

interface ProfileFullscreenGalleryProps {
    photos: string[];
    currentPhotoIndex: number;
    onChangeIndex: (updater: (prev: number) => number) => void;
    onClose: () => void;
}

export function ProfileFullscreenGallery({
    photos,
    currentPhotoIndex,
    onChangeIndex,
    onClose,
}: ProfileFullscreenGalleryProps) {
    const swipeStartXRef = useRef(0);

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label="Fullscreen photo gallery"
            className="fixed inset-0 z-[20000] bg-black flex items-center justify-center animate-in fade-in duration-200 select-none"
            onClick={onClose}
            onTouchStart={(e) => { swipeStartXRef.current = e.touches[0].clientX; }}
            onTouchEnd={(e) => {
                const delta = swipeStartXRef.current - e.changedTouches[0].clientX;
                if (Math.abs(delta) > 50) {
                    e.stopPropagation();
                    if (delta > 0) onChangeIndex(p => p < photos.length - 1 ? p + 1 : p);
                    else onChangeIndex(p => p > 0 ? p - 1 : p);
                }
            }}
        >
            {/* Close button */}
            <button
                type="button"
                aria-label="Close fullscreen gallery"
                className="absolute top-[max(1rem,env(safe-area-inset-top,0px))] right-4 z-50 text-white p-3 bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-full transition-all"
                onClick={(e) => { e.stopPropagation(); onClose(); }}
            >
                <X size={24} />
            </button>

            {/* Photo counter top-left */}
            {photos.length > 1 && (
                <div className="absolute top-[max(1rem,env(safe-area-inset-top,0px))] left-4 z-50 bg-black/50 backdrop-blur-md text-white text-xs font-bold px-3 py-1.5 rounded-full">
                    {currentPhotoIndex + 1} / {photos.length}
                </div>
            )}

            {/* Main image — tap doesn't close, swipe navigates */}
            <img
                src={photos[currentPhotoIndex]}
                alt={`Photo ${currentPhotoIndex + 1}`}
                className="w-full h-full object-contain"
                onClick={(e) => e.stopPropagation()}
            />

            {/* Swipe hint — shows only if multiple photos, fades after 2s via CSS animation */}
            {photos.length > 1 && (
                <div
                    className="absolute bottom-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-black/60 backdrop-blur-md text-white text-xs font-semibold px-4 py-2 rounded-full pointer-events-none"
                    style={{ animation: 'fadeOutDelay 2.5s ease-in-out forwards' }}
                >
                    <span>←</span>
                    <span>Swipe to browse photos</span>
                    <span>→</span>
                </div>
            )}

            {/* Dot indicators */}
            {photos.length > 1 && (
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex gap-2 z-50">
                    {photos.map((_, idx) => (
                        <div
                            key={idx}
                            className={`rounded-full transition-all duration-300 ${idx === currentPhotoIndex ? 'w-5 h-2 bg-white' : 'w-2 h-2 bg-white/40'}`}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
