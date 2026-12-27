'use client';

import { Crown, ShieldCheck, X } from 'lucide-react';

interface GoogleGenderModalProps {
    open: boolean;
    onClose: () => void;
    onSelectGender: (gender: 'Female' | 'Male') => void;
}

/**
 * Prompts users who tap "Continue with Google" without first selecting a profile gender
 * so Female accounts always receive Queen VIP perks, blurred-photo privacy, and accurate funnel tracking.
 */
export default function GoogleGenderModal({ open, onClose, onSelectGender }: GoogleGenderModalProps) {
    if (!open) return null;

    return (
        <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-labelledby="google-gender-modal-title"
        >
            <div className="w-full max-w-md rounded-3xl bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl p-6 relative space-y-5 animate-in zoom-in-95 duration-150">
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close modal"
                    className="absolute top-4 right-4 p-2 rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors cursor-pointer"
                >
                    <X size={18} />
                </button>

                <div className="space-y-1.5 pr-6">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        <ShieldCheck size={14} /> 1-Tap Profile Setup
                    </span>
                    <h3 id="google-gender-modal-title" className="text-xl font-extrabold text-gray-900 dark:text-white">
                        How are you joining?
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                        Select the profile owner&apos;s gender so we can unlock the right privacy shield and continue with Google.
                    </p>
                </div>

                <div className="space-y-3">
                    <button
                        type="button"
                        onClick={() => onSelectGender('Female')}
                        className="w-full p-4 rounded-2xl bg-gradient-to-r from-rose-50 via-pink-50 to-purple-50 dark:from-rose-950/50 dark:via-pink-950/40 dark:to-purple-950/40 border-2 border-pink-300 dark:border-pink-800 hover:border-rose-500 text-left flex items-center justify-between gap-3 transition-all shadow-sm hover:shadow-md cursor-pointer"
                    >
                        <div className="flex items-start gap-3">
                            <span className="text-2xl leading-none mt-0.5">👩</span>
                            <div>
                                <div className="font-extrabold text-sm text-gray-900 dark:text-white flex items-center gap-2 flex-wrap">
                                    <span>Woman (Female)</span>
                                    <span className="inline-flex items-center gap-1 bg-pink-100 dark:bg-pink-950/60 text-pink-700 dark:text-pink-300 border border-pink-200 dark:border-pink-800 text-[10px] font-black px-2 py-0.5 rounded-full uppercase">
                                        <Crown size={10} className="text-amber-500 fill-amber-500" /> Women Only
                                    </span>
                                </div>
                                <p className="text-[11px] text-pink-800 dark:text-pink-200 mt-1">
                                    Blurred-photo lock until accepted, masked phone &amp; Free VIP chat with photo &amp; selfie check.
                                </p>
                            </div>
                        </div>
                    </button>

                    <button
                        type="button"
                        onClick={() => onSelectGender('Male')}
                        className="w-full p-4 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800 hover:border-indigo-500 text-left flex items-center justify-between gap-3 transition-all shadow-sm hover:shadow-md cursor-pointer"
                    >
                        <div className="flex items-start gap-3">
                            <span className="text-2xl leading-none mt-0.5">👨</span>
                            <div>
                                <div className="font-extrabold text-sm text-gray-900 dark:text-white">
                                    Man (Male)
                                </div>
                                <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-1">
                                    AI &amp; 36-Guna Kundali matches, verified profiles &amp; mutual-match chat.
                                </p>
                            </div>
                        </div>
                    </button>
                </div>
            </div>
        </div>
    );
}
