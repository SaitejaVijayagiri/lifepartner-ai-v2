'use client';

import { getApiUrl } from './api';
import { isNativePlatform } from './notifications';

interface TrackEventPayload {
    event_name: string;
    user_id?: string | null;
    session_id?: string | null;
    traffic_source?: string;
    referrer?: string;
    utm_source?: string;
    utm_medium?: string;
    country?: string;
    gender?: string | null;
    metadata?: Record<string, any>;
}

// Memory cache to prevent duplicate events within the same page session
const sentEventsCache = new Set<string>();
const featureThrottleCache = new Map<string, number>();

/**
 * Extracts and persists UTM parameters in sessionStorage.
 */
function getStoredUTM() {
    if (typeof window === 'undefined') return { utm_source: '', utm_medium: '' };
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const utmSource = urlParams.get('utm_source');
        const utmMedium = urlParams.get('utm_medium');

        if (utmSource) {
            sessionStorage.setItem('lp_utm_source', utmSource);
        }
        if (utmMedium) {
            sessionStorage.setItem('lp_utm_medium', utmMedium);
        }

        return {
            utm_source: utmSource || sessionStorage.getItem('lp_utm_source') || '',
            utm_medium: utmMedium || sessionStorage.getItem('lp_utm_medium') || ''
        };
    } catch (_) {
        return { utm_source: '', utm_medium: '' };
    }
}

/**
 * Generates or retrieves a persistent anonymous session identifier.
 */
function getSessionId(): string {
    if (typeof window === 'undefined') return 'srv_session';
    try {
        let sid = sessionStorage.getItem('lp_growth_session_id');
        if (!sid) {
            sid = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
            sessionStorage.setItem('lp_growth_session_id', sid);
        }
        return sid;
    } catch (_) {
        return 'anon_session';
    }
}

/**
 * Core event dispatcher to backend API.
 */
export async function trackEvent(
    eventName: string,
    extra: Partial<TrackEventPayload> = {},
    dedupKey?: string
): Promise<void> {
    if (typeof window === 'undefined') return;

    if (dedupKey && sentEventsCache.has(dedupKey)) {
        return; // Already sent in this browser session
    }
    if (dedupKey) {
        sentEventsCache.add(dedupKey);
    }

    try {
        const utm = getStoredUTM();
        const sessionId = getSessionId();
        const referrer = document.referrer || '';
        const userId = localStorage.getItem('userId') || null;

        const timeZone = Intl?.DateTimeFormat ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';
        const platform = isNativePlatform() ? 'android' : 'web';

        const payload: TrackEventPayload = {
            event_name: eventName,
            user_id: extra.user_id || userId,
            session_id: sessionId,
            referrer,
            utm_source: utm.utm_source,
            utm_medium: utm.utm_medium,
            country: extra.country,
            gender: extra.gender,
            metadata: {
                path: window.location.pathname,
                timezone: timeZone,
                platform,
                ...(extra.metadata || {})
            }
        };

        const apiUrl = getApiUrl();
        const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }
        fetch(`${apiUrl}/analytics/track`, {
            method: 'POST',
            headers,
            credentials: 'include',
            body: JSON.stringify(payload),
            keepalive: true
        }).catch(() => {});
    } catch (_) {
        // Safe fail-silent
    }
}

function emitGtagEvent(eventName: string, params: Record<string, any> = {}): void {
    if (typeof window === 'undefined') return;
    try {
        const gtag = (window as any).gtag;
        if (typeof gtag === 'function') {
            gtag('event', eventName, params);
        }
    } catch (_) {}
}

export const growthTracker = {
    trackLandingVisit: (path?: string) => {
        const currentPath = path || (typeof window !== 'undefined' ? window.location.pathname : '/');
        trackEvent('landing_visit', { metadata: { path: currentPath } }, `landing_${currentPath}`);
    },

    trackRegistrationStarted: (gender?: string) => {
        // Ignore unselected clicks/bots so funnel metrics reflect real Woman vs Man intent
        if (gender !== 'Female' && gender !== 'Male') return;
        emitGtagEvent('registration_started', { gender });
        trackEvent('registration_started', { gender }, `reg_started_${gender}`);
    },

    trackRegistrationCompleted: (gender?: string, method: string = 'email_password') => {
        const normalizedGender = gender === 'Female' || gender === 'Male' ? gender : undefined;
        emitGtagEvent('sign_up', {
            method,
            ...(normalizedGender ? { gender: normalizedGender } : {})
        });
        if (normalizedGender === 'Female') {
            emitGtagEvent('female_sign_up', { method });
        }
    },

    trackProfileViewed: (profileId: string) => {
        trackEvent('profile_viewed', { metadata: { viewed_profile_id: profileId } }, `view_profile_${profileId}`);
    },

    trackMatchViewed: (matchId: string) => {
        trackEvent('match_viewed', { metadata: { match_id: matchId } }, `view_match_${matchId}`);
    },

    trackDailyActive: (userId?: string | null, source: string = 'session_open', force: boolean = false) => {
        if (typeof window === 'undefined') return;
        const resolvedUserId = userId || localStorage.getItem('userId');
        if (!resolvedUserId) return;

        const platform = isNativePlatform() ? 'android' : 'web';
        const istDate = new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
        const storageKey = `lp_daily_active_${resolvedUserId}_${istDate}_${platform}`;

        if (!force) {
            try {
                if (localStorage.getItem(storageKey)) return;
            } catch (_) {}
        }

        try {
            localStorage.setItem(storageKey, new Date().toISOString());
        } catch (_) {}

        trackEvent('user_active', {
            user_id: resolvedUserId,
            metadata: { platform, source, ist_date: istDate }
        });
    },

    trackFeature: (
        feature: string,
        action: string = 'open',
        metadata: Record<string, any> = {},
        throttleMs: number = 60_000
    ) => {
        if (typeof window === 'undefined' || !feature) return;
        const cleanFeature = feature.trim().toLowerCase();
        const cleanAction = (action || 'open').trim().toLowerCase();
        const cacheKey = `${cleanFeature}:${cleanAction}`;
        const now = Date.now();
        const lastSent = featureThrottleCache.get(cacheKey);
        if (throttleMs > 0 && lastSent && (now - lastSent) < throttleMs) {
            return;
        }
        if (featureThrottleCache.size > 500) {
            featureThrottleCache.clear();
        }
        featureThrottleCache.set(cacheKey, now);

        trackEvent(`feature:${cleanFeature}`, {
            metadata: {
                feature: cleanFeature,
                action: cleanAction,
                throttleMs,
                ...metadata
            }
        });
    }
};
