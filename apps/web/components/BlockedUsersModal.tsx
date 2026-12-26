'use client';

import { useEffect } from 'react';
import { Ban, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface BlockedUserEntry {
    blocked_id: string;
    full_name?: string | null;
    avatar_url?: string | null;
    created_at?: string | Date | null;
}

interface BlockedUsersModalProps {
    isOpen: boolean;
    onClose: () => void;
    blockedUsers: BlockedUserEntry[];
    unblockingId: string | null;
    onUnblock: (blockedId: string, fullName: string) => void | Promise<void>;
}

export default function BlockedUsersModal({
    isOpen,
    onClose,
    blockedUsers,
    unblockingId,
    onUnblock,
}: BlockedUsersModalProps) {
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div
            className="fixed inset-0 z-[2050] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-200"
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="blocked-users-modal-title"
                className="bg-white dark:bg-gray-900 rounded-3xl w-full max-w-md shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200 border border-gray-100 dark:border-gray-800 flex flex-col max-h-[85vh]"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="p-5 border-b border-gray-100 dark:border-gray-800 flex justify-between items-center bg-gray-50/50 dark:bg-gray-800/50">
                    <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 bg-red-100 dark:bg-red-900/30 text-red-600 rounded-xl flex items-center justify-center">
                            <Ban size={20} />
                        </div>
                        <div>
                            <h3 id="blocked-users-modal-title" className="font-bold text-base text-gray-900 dark:text-white">
                                Blocked Users
                            </h3>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                                {blockedUsers.length} blocked contact{blockedUsers.length === 1 ? '' : 's'}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        aria-label="Close blocked users modal"
                        onClick={onClose}
                        className="h-9 w-9 flex items-center justify-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* List of Blocked Users */}
                <div className="p-4 space-y-2 overflow-y-auto flex-1">
                    {blockedUsers.length === 0 ? (
                        <div className="py-12 text-center text-gray-400 text-sm">
                            <Ban size={36} className="mx-auto text-gray-300 dark:text-gray-600 mb-2 opacity-50" />
                            <p className="font-medium text-gray-600 dark:text-gray-400">No blocked users</p>
                            <p className="text-xs text-gray-400 mt-0.5">Your block list is currently empty.</p>
                        </div>
                    ) : (
                        blockedUsers.map(u => (
                            <div
                                key={u.blocked_id}
                                className="flex items-center justify-between p-3 rounded-2xl bg-gray-50 dark:bg-gray-800/60 border border-gray-100 dark:border-gray-700/60 hover:border-gray-200 transition-all"
                            >
                                <div className="flex items-center gap-3 min-w-0">
                                    <img
                                        src={u.avatar_url || `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.full_name || 'User')}`}
                                        alt={u.full_name || 'Blocked User'}
                                        className="w-10 h-10 rounded-full object-cover border border-gray-200 dark:border-gray-700 shrink-0"
                                        onError={(e) => {
                                            const target = e.target as HTMLImageElement;
                                            target.onerror = null;
                                            target.src = `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(u.full_name || 'User')}`;
                                        }}
                                    />
                                    <div className="min-w-0">
                                        <p className="font-bold text-sm text-gray-900 dark:text-white truncate">
                                            {u.full_name || 'User'}
                                        </p>
                                        <p className="text-[11px] text-gray-400 truncate">
                                            Blocked {u.created_at ? new Date(u.created_at).toLocaleDateString() : ''}
                                        </p>
                                    </div>
                                </div>

                                <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={unblockingId === u.blocked_id}
                                    onClick={() => onUnblock(u.blocked_id, u.full_name || 'User')}
                                    className="text-xs font-bold px-3 py-1.5 h-auto text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 shrink-0 ml-2"
                                >
                                    {unblockingId === u.blocked_id ? 'Unblocking...' : 'Unblock'}
                                </Button>
                            </div>
                        ))
                    )}
                </div>

                {/* Footer */}
                <div className="p-4 bg-gray-50/50 dark:bg-gray-800/50 border-t border-gray-100 dark:border-gray-800 text-center">
                    <p className="text-[11px] text-gray-400">
                        Unblocking allows you and the user to discover each other and connect again.
                    </p>
                </div>
            </div>
        </div>
    );
}
