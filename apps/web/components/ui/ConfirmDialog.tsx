'use client';

import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ConfirmOptions {
    title?: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'primary';
}

export interface PromptOptions {
    title?: string;
    message: string;
    placeholder?: string;
    defaultValue?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    variant?: 'danger' | 'primary';
    /** Optional exact string the user must type to enable the confirm button (e.g. "DELETE"). */
    requiredText?: string;
}

type DialogState =
    | ({ mode: 'confirm'; resolve: (ok: boolean) => void } & ConfirmOptions)
    | ({ mode: 'prompt'; resolve: (value: string | null) => void } & PromptOptions);

const DialogBridge = {
    open: null as ((state: DialogState) => void) | null,
};

/**
 * Accessible, dark-mode-native replacement for `window.confirm()`.
 * Always resolves to `true` (confirmed) or `false` (cancelled).
 */
export function confirmAction(options: ConfirmOptions | string): Promise<boolean> {
    const normalized: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
    if (!DialogBridge.open) {
        if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
            return Promise.resolve(window.confirm(normalized.message));
        }
        return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
        DialogBridge.open?.({ mode: 'confirm', resolve, ...normalized });
    });
}

/**
 * Accessible, dark-mode-native replacement for `window.prompt()`.
 * Resolves to the entered string, or `null` if cancelled.
 */
export function promptAction(options: PromptOptions | string): Promise<string | null> {
    const normalized: PromptOptions = typeof options === 'string' ? { message: options } : options;
    if (!DialogBridge.open) {
        if (typeof window !== 'undefined' && typeof window.prompt === 'function') {
            return Promise.resolve(window.prompt(normalized.message, normalized.defaultValue || ''));
        }
        return Promise.resolve(null);
    }
    return new Promise<string | null>((resolve) => {
        DialogBridge.open?.({ mode: 'prompt', resolve, ...normalized });
    });
}

export function ConfirmDialogHost() {
    const [dialog, setDialog] = useState<DialogState | null>(null);
    const [inputValue, setInputValue] = useState('');
    const [mounted, setMounted] = useState(false);
    const inputRef = useRef<HTMLInputElement>(null);
    const confirmBtnRef = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        setMounted(true);
        DialogBridge.open = (next) => {
            setInputValue(next.mode === 'prompt' ? (next.defaultValue || '') : '');
            setDialog(next);
        };
        return () => {
            DialogBridge.open = null;
        };
    }, []);

    useEffect(() => {
        if (!dialog) return;
        const timer = setTimeout(() => {
            if (dialog.mode === 'prompt') {
                inputRef.current?.focus();
            } else {
                confirmBtnRef.current?.focus();
            }
        }, 40);

        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                if (dialog.mode === 'confirm') dialog.resolve(false);
                else dialog.resolve(null);
                setDialog(null);
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('keydown', handleKey);
        };
    }, [dialog]);

    if (!mounted || !dialog || typeof document === 'undefined') return null;

    const isDanger = dialog.variant === 'danger';
    const requiredMismatch =
        dialog.mode === 'prompt' &&
        Boolean(dialog.requiredText) &&
        inputValue !== dialog.requiredText;

    const handleCancel = () => {
        if (dialog.mode === 'confirm') dialog.resolve(false);
        else dialog.resolve(null);
        setDialog(null);
    };

    const handleConfirm = () => {
        if (requiredMismatch) return;
        if (dialog.mode === 'confirm') dialog.resolve(true);
        else dialog.resolve(inputValue);
        setDialog(null);
    };

    return createPortal(
        <div
            className="fixed inset-0 z-[1000001] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={handleCancel}
        >
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="lp-confirm-title"
                aria-describedby="lp-confirm-desc"
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-2xl p-5 sm:p-6 space-y-4 animate-in zoom-in-95 duration-150"
            >
                <div className="flex items-start gap-3">
                    <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isDanger
                                ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60'
                                : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800/60'
                        }`}
                    >
                        {isDanger ? <AlertTriangle size={20} /> : <HelpCircle size={20} />}
                    </div>
                    <div className="flex-1 min-w-0">
                        <h3 id="lp-confirm-title" className="text-base font-bold text-gray-900 dark:text-white leading-tight">
                            {dialog.title || (isDanger ? 'Please Confirm' : 'Confirm Action')}
                        </h3>
                        <p id="lp-confirm-desc" className="text-sm text-gray-600 dark:text-gray-300 mt-1 whitespace-pre-line leading-relaxed">
                            {dialog.message}
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={handleCancel}
                        aria-label="Close dialog"
                        className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    >
                        <X size={16} />
                    </button>
                </div>

                {dialog.mode === 'prompt' && (
                    <div className="space-y-1.5">
                        <input
                            ref={inputRef}
                            type="text"
                            value={inputValue}
                            onChange={(e) => setInputValue(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !requiredMismatch) {
                                    e.preventDefault();
                                    handleConfirm();
                                }
                            }}
                            placeholder={dialog.placeholder || (dialog.requiredText ? `Type ${dialog.requiredText} to confirm` : 'Enter value...')}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/60"
                        />
                        {dialog.requiredText && (
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                Type <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{dialog.requiredText}</span> to unlock confirmation.
                            </p>
                        )}
                    </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleCancel}
                        className="w-full sm:w-auto"
                    >
                        {dialog.cancelLabel || 'Cancel'}
                    </Button>
                    <button
                        ref={confirmBtnRef}
                        type="button"
                        onClick={handleConfirm}
                        disabled={requiredMismatch}
                        className={`inline-flex items-center justify-center rounded-md text-sm h-10 px-4 py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 w-full sm:w-auto font-bold cursor-pointer disabled:cursor-not-allowed ${
                            isDanger
                                ? 'bg-rose-600 hover:bg-rose-700 text-white disabled:opacity-50'
                                : 'bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50'
                        }`}
                    >
                        {dialog.confirmLabel || (isDanger ? 'Confirm' : 'Continue')}
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
}
