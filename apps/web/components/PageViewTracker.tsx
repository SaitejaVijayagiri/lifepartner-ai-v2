'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

const CRAWLER_UA_REGEX = /\b(googlebot|bingbot|yandexbot|duckduckbot|baiduspider|slurp|semrushbot|ahrefsbot|mj12bot|petalbot|bytespider|applebot|facebookexternalhit|twitterbot|linkedinbot|pinterestbot|lighthouse|uptimerobot|pingdom|headlesschrome)\b/i;

function getSafeStorage(storage: Storage | undefined, key: string): string | null {
    try {
        return storage ? storage.getItem(key) : null;
    } catch {
        return null;
    }
}

function setSafeStorage(storage: Storage | undefined, key: string, value: string): void {
    try {
        if (storage) storage.setItem(key, value);
    } catch {
        // Ignore storage quota/privacy restrictions
    }
}

export default function PageViewTracker() {
    const pathname = usePathname();
    const lastTrackedPath = useRef<string | null>(null);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        if (CRAWLER_UA_REGEX.test(navigator.userAgent || '')) return;

        const currentPath = pathname || window.location.pathname;
        if (lastTrackedPath.current === currentPath) return;
        lastTrackedPath.current = currentPath;

        const isNewVisitor = !getSafeStorage(window.localStorage, 'lp_visited');
        if (isNewVisitor) {
            setSafeStorage(window.localStorage, 'lp_visited', 'true');
        }

        let sessionId = getSafeStorage(window.sessionStorage, 'lp_growth_session_id');
        if (!sessionId) {
            sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            setSafeStorage(window.sessionStorage, 'lp_growth_session_id', sessionId);
        }

        const urlParams = new URLSearchParams(window.location.search);
        const utmSource = urlParams.get('utm_source') || getSafeStorage(window.sessionStorage, 'lp_utm_source') || '';
        const utmMedium = urlParams.get('utm_medium') || getSafeStorage(window.sessionStorage, 'lp_utm_medium') || '';
        if (utmSource) setSafeStorage(window.sessionStorage, 'lp_utm_source', utmSource);
        if (utmMedium) setSafeStorage(window.sessionStorage, 'lp_utm_medium', utmMedium);

        const isNative = /LifePartnerApp|CapacitorApp|NativeAndroidApp/i.test(navigator.userAgent || '') || urlParams.get('app') === 'native';
        const timeZone = Intl?.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
        const browserLang = navigator.language || 'en';

        const isWebOrigin = window.location.protocol === 'http:' || window.location.protocol === 'https:';
        const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
        const envUrl = process.env.NEXT_PUBLIC_API_URL;
        const API_URL = (envUrl && !envUrl.includes('onrender.com')) ? envUrl : (isLocal ? 'http://localhost:4000' : 'https://lifepartner-backend-295663053086.asia-south1.run.app');
        const pageviewEndpoint = isWebOrigin ? '/api/analytics/pageview' : `${API_URL}/analytics/pageview`;

        // Single authoritative pageview endpoint handles daily_site_analytics + site_views_counter + landing_visit growth_event
        fetch(pageviewEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            keepalive: true,
            body: JSON.stringify({
                path: currentPath,
                is_unique: isNewVisitor,
                session_id: sessionId,
                referrer: document.referrer || 'direct',
                utm_source: utmSource,
                utm_medium: utmMedium,
                platform: isNative ? 'android' : 'web',
                timezone: timeZone,
                language: browserLang
            })
        }).catch(() => {});
    }, [pathname]);

    return null;
}
