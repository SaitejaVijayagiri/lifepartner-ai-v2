'use client';

import { Check, Star, Trash2, X } from 'lucide-react';

interface QuestionReplyModalProps {
    promptText: string;
    value: string;
    submitting: boolean;
    onChange: (value: string) => void;
    onSubmit: () => void | Promise<void>;
    onClose: () => void;
}

export function QuestionReplyModal({
    promptText,
    value,
    submitting,
    onChange,
    onSubmit,
    onClose,
}: QuestionReplyModalProps) {
    return (
        <div
            className="absolute inset-0 bg-black/80 backdrop-blur-md z-[1300] flex items-center justify-center p-6 animate-in fade-in duration-150"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Reply to story question"
                className="bg-slate-900 border border-white/20 rounded-3xl max-w-sm w-full p-5 space-y-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300">💬 Ask / Answer</span>
                    <button type="button" aria-label="Close" onClick={onClose} className="text-white/60 hover:text-white cursor-pointer">
                        <X size={18} />
                    </button>
                </div>
                <p className="text-sm font-bold text-white">{promptText}</p>
                <textarea
                    autoFocus
                    rows={3}
                    maxLength={180}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder="Write your reply..."
                    className="w-full rounded-2xl bg-slate-800 border border-white/15 p-3 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 resize-none"
                />
                <button
                    type="button"
                    disabled={!value.trim() || submitting}
                    onClick={onSubmit}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 font-black text-xs disabled:opacity-50 cursor-pointer"
                >
                    {submitting ? 'Sending...' : 'Send Response'}
                </button>
            </div>
        </div>
    );
}

interface HighlightNameModalProps {
    value: string;
    onChange: (value: string) => void;
    onConfirm: () => void | Promise<void>;
    onClose: () => void;
}

export function HighlightNameModal({
    value,
    onChange,
    onConfirm,
    onClose,
}: HighlightNameModalProps) {
    return (
        <div
            className="absolute inset-0 bg-black/80 backdrop-blur-md z-[1300] flex items-center justify-center p-6 animate-in fade-in duration-150"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-label="Add story to highlights"
                className="bg-slate-900 border border-white/20 rounded-3xl max-w-xs w-full p-5 space-y-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                        <Star size={14} fill="currentColor" /> Add to Highlights
                    </span>
                    <button type="button" aria-label="Close" onClick={onClose} className="text-white/60 hover:text-white cursor-pointer">
                        <X size={18} />
                    </button>
                </div>
                <input
                    type="text"
                    autoFocus
                    maxLength={28}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder="Highlight name (e.g. Travel, Vibes)..."
                    className="w-full rounded-xl bg-slate-800 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                />
                <div className="flex flex-wrap gap-1.5">
                    {['Moments', 'Travel', 'Family', 'Favorites'].map(preset => (
                        <button
                            key={preset}
                            type="button"
                            onClick={() => onChange(preset)}
                            className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white/85 cursor-pointer"
                        >
                            {preset}
                        </button>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={onConfirm}
                    className="w-full py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer flex items-center justify-center gap-1.5"
                >
                    <Check size={14} /> Pin Highlight
                </button>
            </div>
        </div>
    );
}

interface DeleteStoryConfirmModalProps {
    onCancel: () => void;
    onConfirm: () => void | Promise<void>;
}

export function DeleteStoryConfirmModal({
    onCancel,
    onConfirm,
}: DeleteStoryConfirmModalProps) {
    return (
        <div
            className="absolute inset-0 bg-black/80 backdrop-blur-md z-[100] flex items-center justify-center p-6 animate-in fade-in duration-200"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-label="Delete story confirmation"
                className="bg-[#1e1e24] border border-white/20 p-6 rounded-3xl max-w-xs w-full text-center space-y-4 shadow-2xl"
            >
                <div className="w-14 h-14 bg-red-500/20 text-red-400 rounded-full flex items-center justify-center mx-auto border border-red-500/30">
                    <Trash2 size={28} />
                </div>
                <div>
                    <h3 className="text-white font-extrabold text-lg">Delete Story?</h3>
                    <p className="text-white/60 text-xs mt-1">This story will be permanently removed from your profile and feed.</p>
                </div>
                <div className="flex gap-3 pt-2">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="flex-1 py-2.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold transition-all cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={onConfirm}
                        className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white rounded-xl text-xs font-bold transition-all shadow-lg shadow-red-500/30 cursor-pointer"
                    >
                        Delete
                    </button>
                </div>
            </div>
        </div>
    );
}
