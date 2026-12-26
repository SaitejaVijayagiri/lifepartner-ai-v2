'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils'; // Uses the utils we created
import { useVisualViewport } from '@/lib/useVisualViewport';
// Button import is optional if we don't use it in this file directly, but let's keep it clean
// import { Button } from '@/components/ui/button'; 

interface ModalProps {
    isOpen: boolean;
    onClose: () => void;
    title: string;
    description?: string;
    children?: React.ReactNode;
    footer?: React.ReactNode;
    className?: string;
}

export function Modal({ isOpen, onClose, title, description, children, footer, className }: ModalProps) {
    const [mounted, setMounted] = React.useState(false);
    const titleId = React.useId();
    const { isMobile, viewportHeight, viewportTop } = useVisualViewport();

    React.useEffect(() => {
        setMounted(true);
    }, []);

    React.useEffect(() => {
        if (!isOpen) return;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen, onClose]);

    if (!isOpen || !mounted) return null;

    return createPortal(
        <div 
            style={isMobile && viewportHeight > 0 ? {
                top: `${Math.max(0, viewportTop)}px`,
                height: `${viewportHeight}px`,
                maxHeight: `${viewportHeight}px`,
                bottom: 'auto',
            } : undefined}
            className="fixed inset-0 z-[9999999] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={(e) => { e.stopPropagation(); }} // Stop all bubbling
        >
            {/* Backdrop click handler */}
            <div className="absolute inset-0" onClick={(e) => { e.stopPropagation(); onClose(); }} />

            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                style={isMobile && viewportHeight > 0 ? { maxHeight: `${Math.max(240, viewportHeight - 16)}px` } : undefined}
                className={cn(
                    "relative bg-white dark:bg-gray-900 rounded-2xl shadow-2xl w-full max-w-md mx-4 max-h-[90dvh] flex flex-col overflow-hidden border border-gray-100 dark:border-gray-800 animate-in zoom-in-95 duration-200 z-10",
                    className
                )}
                onClick={(e) => e.stopPropagation()} // Prevent closing when clicking content
            >
                {/* Header */}
                <div className="flex justify-between items-center p-6 border-b border-gray-100 dark:border-gray-800 shrink-0">
                    <div>
                        <h3 id={titleId} className="text-lg font-bold text-gray-900 dark:text-gray-100">{title}</h3>
                        {description && <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">{description}</p>}
                    </div>
                    <button
                        type="button"
                        aria-label="Close modal"
                        onClick={(e) => { e.preventDefault(); e.stopPropagation(); onClose(); }}
                        className="h-10 w-10 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 shrink-0"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Body */}
                <div className="p-6 overflow-y-auto flex-1">
                    {children}
                </div>

                {/* Footer */}
                {footer && (
                    <div className="bg-gray-50 dark:bg-gray-800/50 p-4 border-t border-gray-100 dark:border-gray-800 flex justify-end gap-3 shrink-0">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}
