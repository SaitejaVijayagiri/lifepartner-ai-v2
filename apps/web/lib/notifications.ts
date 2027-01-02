import { Capacitor } from '@capacitor/core';
import {
    api,
    persistSessionOnDevice,
    clearPersistentAuthStorage,
    restorePersistentAuthSession,
} from './api';

export const isNativePlatform = () => {
    if (typeof window === 'undefined') return false;
    try {
        if (Capacitor.isNativePlatform()) return true;
    } catch (_) {}
    const w = window as any;
    if (w.AndroidBridge || w.androidBridge) return true;
    if (typeof navigator !== 'undefined' && navigator.userAgent) {
        if (/LifePartnerApp|Capacitor/i.test(navigator.userAgent)) return true;
    }
    if (typeof document !== 'undefined' && (document.documentElement.hasAttribute('data-capacitor') || document.documentElement.classList.contains('native-app-mode'))) {
        return true;
    }
    if (window.location.search.includes('app=') || window.location.search.includes('mode=standalone')) {
        return true;
    }
    return false;
};

export const getCashfreeMode = (): 'sandbox' | 'production' => {
    const envMode = process.env.NEXT_PUBLIC_CASHFREE_MODE;
    if (envMode === 'sandbox' || envMode === 'production') {
        return envMode;
    }
    if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return 'sandbox';
        }
    }
    return 'production';
};

export const startGoogleOAuthFlow = ({
    gender = '',
    age = '',
    intent = '',
    country = '',
    looking_for = '',
    referralCode = ''
}: {
    gender?: string;
    age?: string;
    intent?: string;
    country?: string;
    looking_for?: string;
    referralCode?: string;
} = {}) => {
    if (typeof window === 'undefined') return;
    const isNative = isNativePlatform();
    const search = new URLSearchParams(window.location.search);
    const resolvedCountry = country || (() => {
        try { return localStorage.getItem('pendingUserCountry') || ''; } catch (_) { return ''; }
    })();
    const resolvedReferral = referralCode || search.get('ref') || search.get('code') || (() => {
        try { return localStorage.getItem('referralCode') || ''; } catch (_) { return ''; }
    })();
    const utmSource = search.get('utm_source') || (() => {
        try { return localStorage.getItem('lp_utm_source') || ''; } catch (_) { return ''; }
    })();
    const utmMedium = search.get('utm_medium') || (() => {
        try { return localStorage.getItem('lp_utm_medium') || ''; } catch (_) { return ''; }
    })();
    const rawReferrer = (() => {
        try { return document.referrer || localStorage.getItem('lp_referrer') || ''; } catch (_) { return ''; }
    })();
    const referrer = (() => {
        if (!rawReferrer) return '';
        try {
            const parsed = new URL(rawReferrer);
            return `${parsed.origin}${parsed.pathname}`.slice(0, 180);
        } catch {
            return rawReferrer.split('?')[0].slice(0, 180);
        }
    })();

    const oauthState = encodeURIComponent(JSON.stringify({
        gender,
        age,
        ...(intent ? { intent } : {}),
        ...(looking_for ? { looking_for } : {}),
        ...(resolvedReferral ? { referralCode: resolvedReferral.trim().toUpperCase() } : {}),
        ...(utmSource ? { utm_source: utmSource } : {}),
        ...(utmMedium ? { utm_medium: utmMedium } : {}),
        ...(referrer ? { referrer } : {}),
        ...(resolvedCountry && resolvedCountry !== 'Worldwide' ? { country: resolvedCountry } : {}),
        native: isNative
    }));
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "326304538770-5tskm10njnb8e5kkh1gdp4as7sb7km9b.apps.googleusercontent.com";
    const redirectUri = `${window.location.origin}/auth/callback/google`;
    const startUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=email%20profile%20openid&access_type=offline&prompt=select_account&state=${oauthState}`;

    if (isNative) {
        const bridge = getNativeBridge();
        if (bridge && typeof bridge.openInCustomTab === 'function') {
            bridge.openInCustomTab(startUrl);
            return;
        }
    }
    window.location.href = startUrl;
};

export const getNativeBridge = () => {
    if (typeof window !== 'undefined') {
        const w = window as any;
        return w.AndroidBridge || w.androidBridge || null;
    }
    return null;
};

function urlBase64ToUint8Array(base64String: string) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding)
        .replace(/-/g, '+')
        .replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
        outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
}

/**
 * Cache auth token in CacheStorage so Service Worker can send replies
 * and likes from notifications even if the website tab is completely closed.
 */
export const cacheAuthTokenForWorker = async (token: string | null) => {
    if (typeof window === 'undefined') return;
    try {
        if ('caches' in window) {
            const cache = await caches.open('auth-token');
            if (token && token !== 'null') {
                await cache.put('/token', new Response(token));
            } else {
                await cache.delete('/token');
                await cache.delete('/session.json');
            }
        }
    } catch (_) {}
};

/**
 * Persists a full session backup across localStorage, AndroidBridge, IndexedDB,
 * CacheStorage, and the first-party HttpOnly session cookie.
 */
export const cacheSessionBackup = async (session: { token?: string | null; userId?: string | null; user?: any; onboardingCompleted?: boolean } | null) => {
    if (typeof window === 'undefined') return;
    try {
        if (session === null) {
            await clearPersistentAuthStorage();
            return;
        }
        await persistSessionOnDevice(session);
    } catch (_) {}
};

/**
 * Restores a persisted session backup across all device storage layers and HttpOnly cookies.
 */
export const restoreSessionBackup = async (): Promise<{ token?: string | null; userId?: string | null; user?: any } | null> => {
    if (typeof window === 'undefined') return null;
    try {
        return await restorePersistentAuthSession();
    } catch (_) {
        return null;
    }
};

/**
 * Sync offline queued actions from CacheStorage (replies, likes & match requests)
 * when network connectivity is restored.
 */
export const syncOfflineActions = async () => {
    if (typeof window === 'undefined' || !('caches' in window) || !navigator.onLine) return;
    try {
        const cache = await caches.open('offline-actions');
        const keys = await cache.keys();
        if (keys.length === 0) return;

        console.log(`[Offline Sync] Draining ${keys.length} queued offline actions...`);
        for (const req of keys) {
            try {
                const res = await cache.match(req);
                if (!res) continue;
                const item = await res.json();

                if (item.type === 'request' && item.interactionId && item.action) {
                    if (item.action === 'accept') {
                        await api.interactions.acceptRequest(item.interactionId);
                    } else {
                        await api.interactions.declineRequest(item.interactionId);
                    }
                    await cache.delete(req);
                    console.log(`[Offline Sync] Synced request action: ${item.action} for ${item.interactionId}`);
                } else if (item.type === 'reply' && item.connId && item.text) {
                    await api.chat.sendMessage(item.connId, item.text);
                    await cache.delete(req);
                    console.log(`[Offline Sync] Synced reply for ${item.connId}`);
                } else if (item.type === 'like' && item.messageId) {
                    await api.chat.likeMessage(item.messageId);
                    await cache.delete(req);
                    console.log(`[Offline Sync] Synced like for message ${item.messageId}`);
                }
            } catch (itemErr) {
                console.warn('[Offline Sync] Failed to sync item:', itemErr);
            }
        }
    } catch (e) {
        console.warn('[Offline Sync] Error during sync:', e);
    }
};

if (typeof window !== 'undefined') {
    window.addEventListener('online', () => {
        syncOfflineActions();
    });

    // Proactively drain on page load if online
    if (navigator.onLine) {
        setTimeout(() => syncOfflineActions(), 1500);
    }
}

/**
 * Notifications module:
 * 
 * 1. Mobile APK (Android Capacitor / WebView):
 *    Uses AndroidBridge to register auth token and push tokens.
 *    Supports OneSignal user mapping and lockscreen quick replies.
 * 
 * 2. Web (Chrome, Edge, Firefox, Safari, PWA):
 *    - Primary: Standard W3C Web Push (VAPID) via /sw.js (zero third-party dependency, full support for reply & like actions)
 *    - Optional: OneSignal Web SDK (if ONESIGNAL_APP_ID is configured)
 *    - Fallback: Firebase Web Push
 */
export const Notifications = {
    init: async () => {
        if (typeof window === 'undefined') return;

        // Retrieve auth token (recovering from Bridge / IndexedDB / CacheStorage / cookie if needed)
        let authToken = localStorage.getItem('token');
        if (!authToken || authToken === 'null') {
            try {
                const restored = await restorePersistentAuthSession();
                if (restored?.token) {
                    authToken = restored.token;
                }
            } catch (_) {}
        }

        // Cache token for service worker quick replies
        if (authToken && authToken !== 'null') {
            await cacheAuthTokenForWorker(authToken);
        }

        // Drain any pending offline actions if internet is available
        syncOfflineActions();

        // ----------------------------------------------------
        // A. Native Android Platform (Capacitor / Website APK)
        // ----------------------------------------------------
        if (isNativePlatform()) {
            try {
                let bridge = getNativeBridge();
                let retries = 0;
                while (!bridge && retries < 10) {
                    await new Promise(r => setTimeout(r, 300));
                    bridge = getNativeBridge();
                    retries++;
                }

                if (!bridge) {
                    console.warn('[Push Native] AndroidBridge not found after retries');
                    return;
                }

                if (typeof bridge.enablePush === 'function') {
                    bridge.enablePush();
                }

                if (authToken && authToken !== 'null') {
                    if (typeof bridge.setAuthToken === 'function') {
                        bridge.setAuthToken(authToken);
                    }

                    // Sync User ID with native layer immediately
                    let storedUserId = localStorage.getItem('userId');
                    if (!storedUserId) {
                        try {
                            const u = localStorage.getItem('user');
                            if (u) storedUserId = JSON.parse(u).id;
                        } catch (_) {}
                    }
                    if (storedUserId && typeof bridge.loginUser === 'function') {
                        bridge.loginUser(storedUserId);
                    }

                    // Sync OneSignal App ID with native layer
                    try {
                        const config = await api.notifications.getConfig();
                        if (config?.onesignalAppId && typeof bridge.setOneSignalAppId === 'function') {
                            bridge.setOneSignalAppId(config.onesignalAppId);
                        }
                    } catch (_) {}

                    // Poll for native tokens (both FCM and OneSignal) with progressive backoff (~60s total)
                    // so slow cold starts / 3G connections still reliably capture and upload tokens.
                    const checkAndRegisterNative = async () => {
                        let anyRegistered = false;
                        try {
                            const nativeToken = typeof bridge.getFcmToken === 'function' ? bridge.getFcmToken() : null;
                            if (nativeToken && nativeToken.length > 10) {
                                const res = await api.notifications.register(nativeToken, 'android');
                                if (res?.success) {
                                    console.log('[Push Native] Native FCM token successfully registered.');
                                    anyRegistered = true;
                                }
                            }
                            const osSubId = typeof bridge.getOneSignalSubId === 'function' ? bridge.getOneSignalSubId() : null;
                            if (osSubId && osSubId.length > 10) {
                                const res = await api.notifications.register(osSubId, 'onesignal');
                                if (res?.success) {
                                    console.log('[Push Native] Native OneSignal subscription successfully registered.');
                                    anyRegistered = true;
                                }
                            }
                            if (anyRegistered) {
                                try { localStorage.setItem('lp_push_token_synced_at', String(Date.now())); } catch (_) {}
                            }
                        } catch (err) {
                            console.warn('[Push Native] Registration check failed:', err);
                        }
                        return anyRegistered;
                    };

                    const registered = await checkAndRegisterNative();
                    if (!registered) {
                        const retryDelaysMs = [1000, 1500, 2000, 3000, 4000, 5000, 8000, 10000, 12000, 15000];
                        for (const delay of retryDelaysMs) {
                            await new Promise((r) => setTimeout(r, delay));
                            const ok = await checkAndRegisterNative();
                            if (ok) break;
                        }
                    }
                }
            } catch (e: any) {
                console.error('Push init error (Native):', e.message || String(e));
            }
            return;
        }

        // ----------------------------------------------------
        // B. Web Platform (Browsers, PWA, Desktop & Mobile Web)
        // ----------------------------------------------------
        try {
            // 1. Fetch server notification config (VAPID public key & OneSignal app ID)
            const config = await api.notifications.getConfig();
            const vapidPublicKey = config?.vapidPublicKey || "BMQfQTBi_LHLqDi6iTOwkYV9gF24ojGfuW3RVNQsUD47SaONbnwI4oPV0GngxhStO7n717a_7eorxEtnNiVpyuE";
            const onesignalAppId = config?.onesignalAppId || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID;

            // 2. Initialize OneSignal Web SDK if configured & running on allowed origin
            const osHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
            const isOneSignalOriginAllowed = osHost === 'lifepartnerai.in' || osHost === 'www.lifepartnerai.in' || osHost === 'localhost' || osHost === '127.0.0.1';
            if (onesignalAppId && isOneSignalOriginAllowed) {
                try {
                    const w = window as any;
                    w.OneSignalDeferred = w.OneSignalDeferred || [];
                    w.OneSignalDeferred.push(async function(OneSignal: any) {
                        try {
                            await OneSignal.init({
                                appId: onesignalAppId,
                                allowLocalhostAsSecureOrigin: true,
                                notifyButton: { enable: false },
                                // Keep OneSignal on its own SW scope so it never evicts primary W3C VAPID /sw.js
                                serviceWorkerParam: { scope: '/push/onesignal/' },
                                serviceWorkerPath: 'OneSignalSDKWorker.js'
                            });
                            let storedUserId = localStorage.getItem('userId');
                            if (!storedUserId) {
                                try {
                                    const u = localStorage.getItem('user');
                                    if (u) storedUserId = JSON.parse(u).id;
                                } catch (_) {}
                            }
                            if (storedUserId) {
                                await OneSignal.login(storedUserId);
                            }
                            try {
                                const subId = OneSignal.User?.pushSubscription?.id;
                                if (subId) {
                                    await api.notifications.register(subId, 'onesignal');
                                }
                                OneSignal.User?.pushSubscription?.addEventListener('change', async (event: any) => {
                                    const currentId = event?.current?.id;
                                    if (currentId) {
                                        await api.notifications.register(currentId, 'onesignal');
                                    }
                                });
                            } catch (_) {}
                            console.log('[OneSignal Web] Initialized successfully ✓');
                        } catch (_) {
                            // Ignore OneSignal origin/SDK init failures cleanly; VAPID Web Push remains active
                        }
                    });
                } catch (osErr) {
                    console.warn('[OneSignal Web] Init failed, proceeding with Web Push:', osErr);
                }
            }

            // 3. Register Standard W3C Web Push (VAPID) Service Worker
            if ('serviceWorker' in navigator && 'PushManager' in window) {
                if (Notification.permission === 'default') {
                    // Let the explicit UI prompt or user action request permission
                    console.log('[Web Push] Notification permission is default; waiting for user grant.');
                }

                if (Notification.permission === 'granted' || Notification.permission === 'default') {
                    const swReg = await navigator.serviceWorker.register('/sw.js');
                    // Guard .ready with a timeout so a competing worker can never stall token sync forever
                    const activeReg = await Promise.race([
                        navigator.serviceWorker.ready,
                        new Promise<ServiceWorkerRegistration>((resolve) => setTimeout(() => resolve(swReg), 6000))
                    ]);

                    if (Notification.permission === 'granted' && vapidPublicKey) {
                        const registerSubWithRetry = async (subJson: any) => {
                            for (let attempt = 0; attempt < 2; attempt++) {
                                try {
                                    const res = await api.notifications.registerSubscription(subJson, 'webpush');
                                    if (res?.success) {
                                        try { localStorage.setItem('lp_push_token_synced_at', String(Date.now())); } catch (_) {}
                                    }
                                    return res;
                                } catch (err) {
                                    if (attempt === 1) throw err;
                                    await new Promise((r) => setTimeout(r, 1200));
                                }
                            }
                            return null;
                        };

                        let subscription = await activeReg.pushManager.getSubscription();
                        let needsNewSubscription = !subscription;

                        if (subscription) {
                            try {
                                const regRes = await registerSubWithRetry(subscription.toJSON());
                                if (regRes && regRes.expired) {
                                    console.warn('[Web Push] Existing subscription expired on push service. Renewing...');
                                    await subscription.unsubscribe();
                                    needsNewSubscription = true;
                                } else if (regRes?.success) {
                                    console.log('[Web Push] W3C VAPID subscription validated & registered with backend ✓');
                                }
                            } catch (regErr) {
                                console.warn('[Web Push] Error validating subscription:', regErr);
                            }
                        }

                        if (needsNewSubscription) {
                            try {
                                subscription = await activeReg.pushManager.subscribe({
                                    userVisibleOnly: true,
                                    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
                                });
                                if (subscription) {
                                    await registerSubWithRetry(subscription.toJSON());
                                    console.log('[Web Push] Fresh W3C VAPID subscription created & registered ✓');
                                }
                            } catch (subErr) {
                                console.warn('[Web Push] VAPID subscribe error:', subErr);
                            }
                        }
                    }
                }
            }

            // 4. Fallback Firebase Web Push: ONLY register if standard VAPID was not available or failed
            // (Avoids registering duplicate service workers that fire multiple banners for the same notification)
            if (!vapidPublicKey || !('PushManager' in window)) {
                try {
                    const { requestWebPushPermission } = await import('./firebasePlugin');
                    const fbToken = await requestWebPushPermission();
                    if (fbToken) {
                        await api.notifications.register(fbToken, 'web');
                        console.log('[Web Push] Firebase fallback token registered ✓');
                    }
                } catch (_) {}
            }
        } catch (webErr: any) {
            console.error('[Web Push] Initialization failed:', webErr?.message || webErr);
        }
    },

    /**
     * Explicitly prompt the user for notification permissions and complete subscription.
     */
    requestPermission: async (): Promise<boolean> => {
        if (typeof window === 'undefined') return false;
        if (!('Notification' in window)) return false;

        try {
            const perm = await Notification.requestPermission();
            if (perm === 'granted') {
                await Notifications.init();
                return true;
            }
            return false;
        } catch (err) {
            console.error('Failed to request notification permission:', err);
            return false;
        }
    },

    setupListeners: () => {
        if (!isNativePlatform()) {
            import('./firebasePlugin')
                .then(({ onMessageListener }) => onMessageListener())
                .then((payload) => {
                    console.log('[Web Push] Foreground notification:', payload);
                    Notifications.setupListeners();
                })
                .catch(err => console.log('failed web listener', err));
        }
    },

    getToken: (): string | null => {
        if (isNativePlatform()) {
            const bridge = getNativeBridge();
            if (bridge && typeof bridge.getFcmToken === 'function') {
                return bridge.getFcmToken() || null;
            }
        }
        return null;
    },

    getHideMessagePreview: (): boolean => {
        if (typeof window === 'undefined') return false;
        try {
            const bridge = getNativeBridge();
            if (bridge && typeof bridge.getHideMessagePreview === 'function') {
                return Boolean(bridge.getHideMessagePreview());
            }
            return localStorage.getItem('hide_message_preview') === 'true';
        } catch (_) {
            return false;
        }
    },

    setHideMessagePreview: async (hide: boolean): Promise<void> => {
        if (typeof window === 'undefined') return;
        try {
            localStorage.setItem('hide_message_preview', String(Boolean(hide)));
            const bridge = getNativeBridge();
            if (bridge && typeof bridge.setHideMessagePreview === 'function') {
                bridge.setHideMessagePreview(Boolean(hide));
            }
            if ('caches' in window) {
                const cache = await caches.open('auth-token');
                await cache.put('/hide-preview', new Response(hide ? 'true' : 'false'));
            }
        } catch (_) {}
    },

    unregister: async () => {
        try {
            // Opt-out of OneSignal Web SDK if present
            try {
                const w = window as any;
                if (w.OneSignal?.User?.pushSubscription?.optOut) {
                    await w.OneSignal.User.pushSubscription.optOut();
                }
            } catch (_) {}

            if (isNativePlatform()) {
                const bridge = getNativeBridge();
                if (bridge && typeof bridge.disablePush === 'function') {
                    bridge.disablePush();
                }
                const token = Notifications.getToken();
                await api.notifications.unregister(token || undefined);
            } else {
                if ('serviceWorker' in navigator) {
                    try {
                        const reg = await navigator.serviceWorker.ready;
                        const sub = await reg.pushManager.getSubscription();
                        if (sub) {
                            await sub.unsubscribe();
                            await api.notifications.unregister(JSON.stringify(sub.toJSON()));
                        }
                    } catch (_) {}
                }
                // Call backend unregister to ensure push_notifications_enabled: false is saved
                await api.notifications.unregister();
            }
        } catch (e) {
            console.error("Failed to unregister push", e);
        }
    }
};

/**
 * Captures or refreshes push notification opt-in right after a high-intent user action
 * (sending an interest request, accepting a match, or completing onboarding).
 */
export const promptPushAfterHighIntent = (reason?: string) => {
    if (typeof window === 'undefined') return;
    if (isNativePlatform()) {
        Notifications.init().catch(() => {});
        return;
    }
    if ('Notification' in window && Notification.permission === 'default') {
        window.dispatchEvent(new CustomEvent('lp:intent-push', { detail: { reason } }));
    } else if ('Notification' in window && Notification.permission === 'granted') {
        Notifications.init().catch(() => {});
    }
};
