'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, ShieldCheck, X } from 'lucide-react';

interface VerificationBadgeProps {
    size?: number;
    className?: string;
    showTooltip?: boolean;
    /** When true, clicking/tapping opens a concise explanation modal of what Selfie Verified means. */
    interactive?: boolean;
    /** Optional label variant rendered next to the blue tick icon. */
    label?: string;
    labelClassName?: string;
}

export default function VerificationBadge({
    size = 16,
    className = '',
    showTooltip = true,
    interactive = true,
    label,
    labelClassName = ''
}: VerificationBadgeProps) {
    const [open, setOpen] = useState(false);
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        setMounted(true);
    }, []);

    const icon = (
        <BadgeCheck
            size={size}
            fill="#2563EB"
            className="text-white shrink-0 drop-shadow-[0_1px_2px_rgba(37,99,235,0.35)]"
            strokeWidth={2.2}
        />
    );

    const modal = open && mounted && typeof document !== 'undefined'
        ? createPortal(
            <div
                className="fixed inset-0 z-[100000] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
                onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                }}
            >
                <div
                    className="bg-white dark:bg-gray-900 rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-gray-200 dark:border-gray-800 space-y-3 animate-in zoom-in-95 duration-150"
                    onClick={(e) => e.stopPropagation()}
                    role="dialog"
                    aria-modal="true"
                    aria-label="About Selfie Verified badge"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex items-center justify-center shrink-0">
                                <BadgeCheck size={24} fill="#2563EB" className="text-white" />
                            </div>
                            <div>
                                <h3 className="font-bold text-gray-900 dark:text-white text-base leading-tight">
                                    Selfie Verified Profile
                                </h3>
                                <p className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                                    Live Camera Pose Check Passed
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setOpen(false)}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                            aria-label="Close"
                        >
                            <X size={16} />
                        </button>
                    </div>

                    <p className="text-xs text-gray-600 dark:text-gray-300 leading-relaxed">
                        This member completed a live selfie check confirming their face matches their profile photos. Email/phone verification is separate and never shows the blue tick.
                    </p>

                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5 text-[11px] text-gray-600 dark:text-gray-300">
                        <div className="flex items-center gap-2">
                            <ShieldCheck size={13} className="text-emerald-500 shrink-0" />
                            <span>Live selfies are private &amp; auto-deleted after verification.</span>
                        </div>
                        <div className="flex items-center gap-2">
                            <ShieldCheck size={13} className="text-blue-500 shrink-0" />
                            <span>If all verified photos are replaced, the blue tick pauses until re-checked.</span>
                        </div>
                    </div>

                    <p className="text-[10px] text-gray-400 dark:text-gray-500 leading-snug">
                        Note: Selfie verification confirms photo authenticity only — it is not a criminal or background check. Always stay safe when meeting in person.
                    </p>

                    <button
                        type="button"
                        onClick={() => setOpen(false)}
                        className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                        Got it
                    </button>
                </div>
            </div>,
            document.body
        )
        : null;

    if (!interactive) {
        return (
            <span
                className={`inline-flex items-center justify-center gap-1 shrink-0 ${className}`}
                title={showTooltip ? 'Selfie Verified' : undefined}
                aria-label="Selfie Verified"
                role="img"
            >
                {icon}
                {label && <span className={labelClassName}>{label}</span>}
            </span>
        );
    }

    return (
        <>
            <button
                type="button"
                onClick={(e) => {
                    e.stopPropagation();
                    setOpen(true);
                }}
                className={`inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer hover:scale-110 transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-full ${className}`}
                title={showTooltip ? 'Selfie Verified — tap for details' : undefined}
                aria-label="Selfie Verified — view verification details"
            >
                {icon}
                {label && <span className={labelClassName}>{label}</span>}
            </button>
            {modal}
        </>
    );
}
