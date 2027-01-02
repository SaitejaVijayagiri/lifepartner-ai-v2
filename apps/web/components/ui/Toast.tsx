'use client';

import { useState, useEffect, useMemo } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
    label: string;
    onClick: () => void;
}

interface ToastMessage {
    id: string;
    message: string;
    type: ToastType;
    action?: ToastAction;
}

const ToastContext = {
    add: (_message: string, _type: ToastType, _action?: ToastAction) => {},
};

export const useToast = () => {
    return useMemo(() => ({
        success: (msg: string, action?: ToastAction) => ToastContext.add(msg, 'success', action),
        error: (msg: string, action?: ToastAction) => ToastContext.add(msg, 'error', action),
        info: (msg: string, action?: ToastAction) => ToastContext.add(msg, 'info', action),
    }), []);
};

export function Toaster() {
    const [toasts, setToasts] = useState<ToastMessage[]>([]);

    useEffect(() => {
        ToastContext.add = (message, type, action) => {
            const id = Math.random().toString(36).substring(7);
            setToasts((prev) => [...prev.slice(-3), { id, message, type, action }]);
            setTimeout(() => {
                setToasts((prev) => prev.filter((t) => t.id !== id));
            }, action ? 6500 : type === 'error' ? 4500 : 3200);
        };
    }, []);

    if (toasts.length === 0) return null;

    return (
        <div
            aria-live="polite"
            aria-atomic="false"
            className="fixed top-[calc(env(safe-area-inset-top,0px)+1rem)] right-4 left-4 sm:left-auto z-[1000000] flex flex-col gap-2 pointer-events-none items-end"
        >
            {toasts.map((toast) => (
                <div
                    key={toast.id}
                    role={toast.type === 'error' ? 'alert' : 'status'}
                    className={`
                        w-full sm:w-auto sm:min-w-[300px] max-w-[calc(100vw-2rem)] sm:max-w-sm bg-white/95 dark:bg-gray-900/95 backdrop-blur-md border border-gray-200/80 dark:border-gray-800 shadow-xl rounded-xl p-3.5 flex items-start gap-3 animate-in slide-in-from-right duration-200 pointer-events-auto
                        ${toast.type === 'success' ? 'border-l-4 border-l-emerald-500' : ''}
                        ${toast.type === 'error' ? 'border-l-4 border-l-rose-500' : ''}
                        ${toast.type === 'info' ? 'border-l-4 border-l-blue-500' : ''}
                    `}
                >
                    <div className="mt-0.5 shrink-0">
                        {toast.type === 'success' && <CheckCircle2 size={18} className="text-emerald-500" />}
                        {toast.type === 'error' && <AlertCircle size={18} className="text-rose-500" />}
                        {toast.type === 'info' && <Info size={18} className="text-blue-500" />}
                    </div>
                    <div className="flex-1 min-w-0">
                        <p className={`text-xs font-bold uppercase tracking-wide ${
                            toast.type === 'success'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : toast.type === 'error'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : 'text-blue-700 dark:text-blue-400'
                        }`}>
                            {toast.type === 'success' ? 'Success' : toast.type === 'error' ? 'Error' : 'Notice'}
                        </p>
                        <p className="text-sm text-gray-700 dark:text-gray-200 leading-snug break-words">{toast.message}</p>
                        {toast.action && (
                            <button
                                type="button"
                                onClick={() => {
                                    const handler = toast.action?.onClick;
                                    setToasts((prev) => prev.filter((t) => t.id !== toast.id));
                                    handler?.();
                                }}
                                className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                            >
                                {toast.action.label}
                            </button>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => setToasts((prev) => prev.filter((t) => t.id !== toast.id))}
                        aria-label="Dismiss notification"
                        className="p-1 rounded-md text-gray-400 hover:text-gray-700 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors shrink-0"
                    >
                        <X size={14} />
                    </button>
                </div>
            ))}
        </div>
    );
}
