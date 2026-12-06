'use client';

import { useState, useEffect, useMemo } from 'react';

export type ToastType = 'success' | 'error' | 'info';

interface ToastMessage {
    id: string;
    message: string;
    type: ToastType;
}

const ToastContext = {
    add: (message: string, type: ToastType) => { },
};

export const useToast = () => {
    return useMemo(() => ({
        success: (msg: string) => ToastContext.add(msg, 'success'),
        error: (msg: string) => ToastContext.add(msg, 'error'),
        info: (msg: string) => ToastContext.add(msg, 'info'),
    }), []);
};

export function Toaster() {
    const [toasts, setToasts] = useState<ToastMessage[]>([]);

    useEffect(() => {
        ToastContext.add = (message, type) => {
            const id = Math.random().toString(36).substring(7);
            setToasts((prev) => [...prev, { id, message, type }]);
            setTimeout(() => {
                setToasts((prev) => prev.filter((t) => t.id !== id));
            }, 3000);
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
                    </div>
                </div>
            ))}
        </div>
    );
}
