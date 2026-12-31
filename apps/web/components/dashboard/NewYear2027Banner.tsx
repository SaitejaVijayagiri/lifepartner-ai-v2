'use client';

import { useEffect, useState } from 'react';
import { Bell, Sparkles, X } from 'lucide-react';
import { Notifications, isNativePlatform } from '@/lib/notifications';

const DISMISS_KEY = 'lp_ny2027_banner_dismissed';

interface NewYear2027BannerProps {
    userName?: string | null;
}

function isLocalNewYearBannerWindow(date: Date = new Date()): boolean {
    return date.getFullYear() === 2027 && date.getMonth() === 0 && date.getDate() >= 1 && date.getDate() <= 3;
}

function formatFirstName(raw?: string | null): string {
    const token = (raw || '').trim().split(/\s+/)[0] || '';
    if (!token || token.length < 2) return '';
    return token.charAt(0).toUpperCase() + token.slice(1).toLowerCase();
}

export default function NewYear2027Banner({ userName }: NewYear2027BannerProps) {
    const [visible, setVisible] = useState(false);
    const [canPromptPush, setCanPromptPush] = useState(false);
    const [enablingPush, setEnablingPush] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (!isLocalNewYearBannerWindow(new Date())) return;

        try {
            if (localStorage.getItem(DISMISS_KEY) === '1') return;
        } catch {
            // Continue showing if storage is unavailable
        }

        if (!isNativePlatform() && 'Notification' in window && Notification.permission === 'default') {
            setCanPromptPush(true);
        }

        setVisible(true);
    }, []);

    if (!visible) return null;

    const firstName = formatFirstName(userName);

    const handleDismiss = () => {
        try {
            localStorage.setItem(DISMISS_KEY, '1');
        } catch {
            // Non-blocking
        }
        setVisible(false);
    };

    const handleEnableNotifications = async () => {
        if (enablingPush) return;
        setEnablingPush(true);
        try {
            await Notifications.requestPermission();
            Notifications.setupListeners();
            if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission !== 'default') {
                setCanPromptPush(false);
            }
        } catch (err) {
            console.error('[NewYear2027Banner] Notification opt-in failed:', err);
        } finally {
            setEnablingPush(false);
        }
    };

    return (
        <div
            role="region"
            aria-label="New Year 2027 greeting"
            className="relative mb-3 sm:mb-4 overflow-hidden rounded-2xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-600 via-purple-600 to-fuchsia-600 p-4 sm:p-5 text-white shadow-md"
        >
            <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss New Year 2027 greeting"
                className="absolute top-3 right-3 rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white transition-colors"
            >
                <X className="h-4 w-4" />
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pr-7">
                <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 backdrop-blur-sm">
                        <Sparkles className="h-5 w-5 text-amber-200" />
                    </div>
                    <div className="min-w-0">
                        <h2 className="text-sm sm:text-base font-bold tracking-tight">
                            {firstName ? `Happy New Year 2027, ${firstName}!` : 'Happy New Year 2027!'}
                        </h2>
                        <p className="mt-0.5 text-xs sm:text-sm text-white/90 leading-snug">
                            Wishing you joy, good health, and meaningful connections in 2027. Thank you for being part of the LifePartner AI community.
                        </p>
                    </div>
                </div>

                {canPromptPush && (
                    <button
                        type="button"
                        onClick={handleEnableNotifications}
                        disabled={enablingPush}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 self-start sm:self-center rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-indigo-700 shadow-sm hover:bg-indigo-50 active:scale-[0.98] disabled:opacity-70 transition-all"
                    >
                        <Bell className="h-3.5 w-3.5" />
                        <span>{enablingPush ? 'Enabling...' : 'Enable Notifications'}</span>
                    </button>
                )}
            </div>
        </div>
    );
}
