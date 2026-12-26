'use client';

import { useEffect, useRef, useState } from 'react';
import { isNativePlatform } from '@/lib/notifications';

declare global {
    interface Window {
        adsbygoogle: any[];
    }
}

interface GoogleAdBannerProps {
    slotId?: string;
    format?: 'auto' | 'horizontal' | 'rectangle';
    compact?: boolean;
    className?: string;
}

export default function GoogleAdBanner({
    slotId = '1994444490',
    format = 'auto',
    compact = false,
    className = ''
}: GoogleAdBannerProps) {
    const initialized = useRef(false);
    const insRef = useRef<HTMLModElement | null>(null);
    const [hidden, setHidden] = useState(false);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (isNativePlatform()) {
            setHidden(true);
            return;
        }

        let cancelled = false;
        let attempts = 0;
        let timer: ReturnType<typeof setTimeout> | null = null;

        const tryPushAd = () => {
            if (cancelled || initialized.current) return;
            const el = insRef.current;
            if (!el) return;
            const rect = el.getBoundingClientRect();
            const parentRect = el.parentElement?.getBoundingClientRect();
            const availableWidth = Math.max(rect.width, parentRect?.width || 0);

            // Avoid AdSense TagError: "No slot size for availableWidth=0" in hidden/unlaid-out containers
            if (availableWidth < 50) {
                attempts += 1;
                if (attempts < 10) {
                    timer = setTimeout(tryPushAd, 250);
                } else {
                    setHidden(true);
                }
                return;
            }

            try {
                (window as any).__ensureWebAdSense?.();
                (window.adsbygoogle = window.adsbygoogle || []).push({});
                initialized.current = true;
            } catch (err) {
                console.error('AdSense Error:', err);
                setHidden(true);
            }
        };

        timer = setTimeout(tryPushAd, 120);

        // Collapse gracefully if AdSense marks slot unfilled or adblocker blocks rendering
        const observer = typeof MutationObserver !== 'undefined' && insRef.current
            ? new MutationObserver(() => {
                const status = insRef.current?.getAttribute('data-ad-status');
                if (status === 'unfilled') {
                    setHidden(true);
                }
            })
            : null;

        if (observer && insRef.current) {
            observer.observe(insRef.current, { attributes: true, attributeFilter: ['data-ad-status'] });
        }

        const fallbackCheck = setTimeout(() => {
            if (cancelled || !insRef.current) return;
            const status = insRef.current.getAttribute('data-ad-status');
            const hasIframe = Boolean(insRef.current.querySelector('iframe'));
            if (status === 'unfilled' || (!hasIframe && insRef.current.clientHeight < 20)) {
                setHidden(true);
            }
        }, 4500);

        return () => {
            cancelled = true;
            if (timer) clearTimeout(timer);
            clearTimeout(fallbackCheck);
            observer?.disconnect();
        };
    }, []);

    if (hidden || (typeof window !== 'undefined' && isNativePlatform())) {
        return null;
    }

    return (
        <div
            className={`w-full ${compact ? 'my-1 min-h-[60px] p-1.5' : 'my-5 min-h-[90px] p-2'} bg-gray-50/70 dark:bg-slate-900/60 flex flex-col items-center justify-center overflow-hidden border border-gray-200/70 dark:border-slate-800 rounded-xl relative ${className}`}
        >
            <div className="absolute top-1 right-2 text-[9px] text-gray-400 uppercase tracking-widest z-10 pointer-events-none">
                Advertisement
            </div>
            <ins
                ref={insRef}
                className="adsbygoogle"
                style={{ display: 'block', minWidth: '280px', width: '100%' }}
                data-ad-client="ca-pub-1408290775036355"
                data-ad-slot={slotId}
                data-ad-format={format}
                data-full-width-responsive="true"
            />
        </div>
    );
}
