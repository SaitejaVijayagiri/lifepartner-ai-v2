'use client';

import { useState, useEffect, useMemo } from 'react';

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
    add: (message: string, type: ToastType, action?: ToastAction) => { },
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
            setToasts((prev) => [...prev, { id, message, type, action }]);
            setTimeout(() => {
                setToasts((prev) => prev.filter((t) => t.id !== id));
            }, action ? 6500 : 3000);
        };
    }, []);

    if (toasts.length === 0) return null;

    return (
        <div className="fixed top-[calc(env(safe-area-inset-top,0px)+1rem)] right-4 left-4 sm:left-auto z-[1000000] flex flex-col gap-2 pointer-events-none items-end">
            {toasts.map((toast) => (
                <div
                    key={toast.id}
                    className={`
                        w-full sm:w-auto sm:min-w-[300px] max-w-[calc(100vw-2rem)] sm:max-w-sm bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-lg rounded-xl p-4 flex items-center gap-3 transform animate-in slide-in-from-right duration-300 pointer-events-auto
                        ${toast.type === 'success' ? 'border-l-4 border-l-green-500' : ''}
                        ${toast.type === 'error' ? 'border-l-4 border-l-red-500' : ''}
                        ${toast.type === 'info' ? 'border-l-4 border-l-blue-500' : ''}
                    `}
                >
                    <div className="flex-1">
                        <p className={`text-sm font-semibold ${toast.type === 'success' ? 'text-green-700 dark:text-green-400' : toast.type === 'error' ? 'text-red-700 dark:text-red-400' : 'text-gray-800 dark:text-gray-100'}`}>
                            {toast.type === 'success' && 'Success'}
                            {toast.type === 'error' && 'Error'}
                            {toast.type === 'info' && 'Info'}
                        </p>
                        <p className="text-sm text-gray-600 dark:text-gray-300">{toast.message}</p>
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
                </div>
            ))}
        </div>
    );
}
