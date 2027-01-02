import { isProfileOnboardingComplete, resolveAuthenticatedRedirectPath } from './onboardingUtils';
import { getBackendApiUrl } from './config';

export const getApiUrl = getBackendApiUrl;

const API_URL = getApiUrl();

const AUTH_DB_NAME = 'lp-auth-db';
const AUTH_DB_STORE = 'kv';
const AUTH_DB_KEY = 'session';
const EXPLICIT_LOGOUT_SESSION_KEY = 'lp_explicit_logout';

export interface AuthSessionPayload {
    token?: string | null;
    userId?: string | null;
    user?: any;
    onboardingCompleted?: boolean;
}

let storyFeedCache: { data: any; timestamp: number } | null = null;
const profileDetailsCache = new Map<string, { data: any; timestamp: number }>();
const inFlightGets = new Map<string, Promise<any>>();
let inFlightSessionRecovery: Promise<{ token: string | null; explicitlyInvalid: boolean }> | null = null;
let inFlightSessionRestore: Promise<{ token: string | null; userId: string | null; user?: any } | null> | null = null;
let syncedSessionTokenInTab: string | null = null;
let hasCheckedCrossOriginCookieInTab = false;
let authMutationEpoch = 0;

export function hasExplicitLogoutFlag(): boolean {
    if (typeof window === 'undefined') return false;
    try {
        return sessionStorage.getItem(EXPLICIT_LOGOUT_SESSION_KEY) === '1';
    } catch {
        return false;
    }
}

export function markExplicitLogout(): void {
    if (typeof window === 'undefined') return;
    try {
        sessionStorage.setItem(EXPLICIT_LOGOUT_SESSION_KEY, '1');
    } catch {}
}

export function clearExplicitLogoutFlag(): void {
    if (typeof window === 'undefined') return;
    try {
        sessionStorage.removeItem(EXPLICIT_LOGOUT_SESSION_KEY);
    } catch {}
}

function normalizeAuthValue(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return null;
    return trimmed;
}

function createTimeoutController(ms: number): { signal?: AbortSignal; cleanup: () => void } {
    if (typeof AbortController === 'undefined') {
        return { cleanup: () => {} };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
        try { controller.abort(); } catch (_) {}
    }, ms);
    return {
        signal: controller.signal,
        cleanup: () => clearTimeout(timer),
    };
}

function getNativeBridge(): any {
    if (typeof window === 'undefined') return null;
    const w = window as any;
    return w.AndroidBridge || w.androidBridge || null;
}

function readNativeBridgeSession(): { token: string | null; userId: string | null } {
    const bridge = getNativeBridge();
    if (!bridge) return { token: null, userId: null };
    let token: string | null = null;
    let userId: string | null = null;
    try {
        if (typeof bridge.getAuthToken === 'function') {
            token = normalizeAuthValue(bridge.getAuthToken());
        }
    } catch (_) {}
    try {
        if (typeof bridge.getUserId === 'function') {
            userId = normalizeAuthValue(bridge.getUserId());
        }
    } catch (_) {}
    return { token, userId };
}

function readNativeBridgeToken(): string | null {
    return readNativeBridgeSession().token;
}

function syncNativeBridgeSession(token: string | null, userId?: string | null): void {
    const bridge = getNativeBridge();
    if (!bridge) return;
    try {
        if (token) {
            if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken(token);
            if (userId && typeof bridge.loginUser === 'function') bridge.loginUser(userId);
        } else if (userId === null) {
            if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken('');
            if (typeof bridge.logoutUser === 'function') bridge.logoutUser();
        }
    } catch (_) {}
}

function resolveOnboardingCompletedFlag(user?: any, explicitFlag?: boolean): boolean | undefined {
    if (typeof explicitFlag === 'boolean') return explicitFlag;
    if (typeof user?.onboarding_completed === 'boolean') return user.onboarding_completed;
    if (user && (user.gender || user.age || user.city || user.location?.city || user.photoUrl || user.avatar_url)) {
        const hasPhoto = Boolean(user.photoUrl || user.avatar_url || (Array.isArray(user.photos) && user.photos.length > 0));
        return isProfileOnboardingComplete(user, hasPhoto);
    }
    try {
        if (typeof window !== 'undefined' && localStorage.getItem('onboarding_completed') === 'true') {
            return true;
        }
    } catch (_) {}
    return undefined;
}

async function readIndexedDbSession(): Promise<AuthSessionPayload | null> {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
    return new Promise((resolve) => {
        let settled = false;
        const finish = (val: AuthSessionPayload | null) => {
            if (!settled) {
                settled = true;
                resolve(val);
            }
        };
        const timer = setTimeout(() => finish(null), 1200);
        try {
            const req = window.indexedDB.open(AUTH_DB_NAME, 1);
            req.onupgradeneeded = () => {
                try {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(AUTH_DB_STORE)) {
                        db.createObjectStore(AUTH_DB_STORE);
                    }
                } catch (_) {}
            };
            req.onerror = () => {
                clearTimeout(timer);
                finish(null);
            };
            req.onsuccess = () => {
                try {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(AUTH_DB_STORE)) {
                        db.close();
                        clearTimeout(timer);
                        finish(null);
                        return;
                    }
                    const tx = db.transaction(AUTH_DB_STORE, 'readonly');
                    const store = tx.objectStore(AUTH_DB_STORE);
                    const getReq = store.get(AUTH_DB_KEY);
                    getReq.onsuccess = () => {
                        const res = getReq.result && typeof getReq.result === 'object' ? getReq.result : null;
                        db.close();
                        clearTimeout(timer);
                        finish(res);
                    };
                    getReq.onerror = () => {
                        db.close();
                        clearTimeout(timer);
                        finish(null);
                    };
                } catch (_) {
                    clearTimeout(timer);
                    finish(null);
                }
            };
        } catch (_) {
            clearTimeout(timer);
            finish(null);
        }
    });
}

async function writeIndexedDbSession(session: AuthSessionPayload | null): Promise<void> {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return;
    return new Promise((resolve) => {
        let settled = false;
        const finish = () => {
            if (!settled) {
                settled = true;
                resolve();
            }
        };
        const timer = setTimeout(finish, 1200);
        try {
            const req = window.indexedDB.open(AUTH_DB_NAME, 1);
            req.onupgradeneeded = () => {
                try {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(AUTH_DB_STORE)) {
                        db.createObjectStore(AUTH_DB_STORE);
                    }
                } catch (_) {}
            };
            req.onerror = () => {
                clearTimeout(timer);
                finish();
            };
            req.onsuccess = () => {
                try {
                    const db = req.result;
                    if (!db.objectStoreNames.contains(AUTH_DB_STORE)) {
                        db.close();
                        clearTimeout(timer);
                        finish();
                        return;
                    }
                    const tx = db.transaction(AUTH_DB_STORE, 'readwrite');
                    const store = tx.objectStore(AUTH_DB_STORE);
                    if (session === null) {
                        store.delete(AUTH_DB_KEY);
                    } else {
                        store.put({ ...session, ts: Date.now() }, AUTH_DB_KEY);
                    }
                    tx.oncomplete = () => {
                        db.close();
                        clearTimeout(timer);
                        finish();
                    };
                    tx.onerror = () => {
                        db.close();
                        clearTimeout(timer);
                        finish();
                    };
                    tx.onabort = () => {
                        db.close();
                        clearTimeout(timer);
                        finish();
                    };
                } catch (_) {
                    clearTimeout(timer);
                    finish();
                }
            };
        } catch (_) {
            clearTimeout(timer);
            finish();
        }
    });
}

async function readCacheStorageSession(): Promise<AuthSessionPayload | null> {
    if (typeof window === 'undefined' || !('caches' in window)) return null;
    try {
        const cache = await caches.open('auth-token');
        let token: string | null = null;
        let userId: string | null = null;
        let user: any = null;
        let onboardingCompleted: boolean | undefined = undefined;

        const sessRes = await cache.match('/session.json');
        if (sessRes) {
            const parsed = await sessRes.json().catch(() => null);
            if (parsed) {
                token = normalizeAuthValue(parsed.token);
                userId = normalizeAuthValue(parsed.userId || parsed.user?.id);
                user = parsed.user || null;
                if (typeof parsed.onboardingCompleted === 'boolean') {
                    onboardingCompleted = parsed.onboardingCompleted;
                }
            }
        }
        if (!token) {
            const tokRes = await cache.match('/token');
            if (tokRes) {
                token = normalizeAuthValue(await tokRes.text());
            }
        }
        return (token || userId || user) ? { token, userId, user, onboardingCompleted } : null;
    } catch (_) {
        return null;
    }
}

async function writeCacheStorageSession(session: AuthSessionPayload | null): Promise<void> {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
        const cache = await caches.open('auth-token');
        if (session === null) {
            await cache.delete('/token');
            await cache.delete('/session.json');
            return;
        }
        const token = normalizeAuthValue(session.token);
        if (token) {
            await cache.put('/token', new Response(token));
        }
        await cache.put('/session.json', new Response(JSON.stringify({
            token: token || null,
            userId: normalizeAuthValue(session.userId || session.user?.id) || null,
            user: session.user || null,
            onboardingCompleted: session.onboardingCompleted,
            ts: Date.now(),
        }), { headers: { 'Content-Type': 'application/json' } }));
    } catch (_) {}
}

function canUseSameOriginSessionApi(): boolean {
    return typeof window !== 'undefined' && typeof window.location?.origin === 'string' && window.location.origin.startsWith('http');
}

async function postServerSessionCookie(token: string): Promise<void> {
    if (!canUseSameOriginSessionApi()) return;
    const { signal, cleanup } = createTimeoutController(3500);
    try {
        await fetch('/api/auth/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ token }),
            signal,
        });
    } catch (_) {
    } finally {
        cleanup();
    }
}

async function fetchServerSessionCookie(): Promise<{ token: string | null; userId: string | null; user?: any; unauthorized?: boolean; transientError?: boolean } | null> {
    if (!canUseSameOriginSessionApi()) return null;
    const { signal, cleanup } = createTimeoutController(6000);
    try {
        const res = await fetch('/api/auth/session', {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal,
        });
        if (res.status === 401 || res.status === 403) {
            return { token: null, userId: null, unauthorized: true };
        }
        if (res.status >= 500) {
            return { token: null, userId: null, transientError: true };
        }
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        const token = normalizeAuthValue(data?.token);
        if (!token) return null;
        return {
            token,
            userId: normalizeAuthValue(data?.userId || data?.user?.id),
            user: data?.user || null,
        };
    } catch (_) {
        return { token: null, userId: null, transientError: true };
    } finally {
        cleanup();
    }
}

async function deleteServerSessionCookie(): Promise<void> {
    if (!canUseSameOriginSessionApi()) return;
    const { signal, cleanup } = createTimeoutController(2500);
    try {
        await fetch('/api/auth/session', {
            method: 'DELETE',
            credentials: 'same-origin',
            signal,
        });
    } catch (_) {
    } finally {
        cleanup();
    }
}

function hydrateLocalStorageSession(token: string | null, userId: string | null, user?: any, onboardingCompleted?: boolean): void {
    if (typeof window === 'undefined') return;
    try {
        if (token) localStorage.setItem('token', token);
        if (userId) localStorage.setItem('userId', userId);
        if (user) {
            const nextUser = typeof onboardingCompleted === 'boolean'
                ? { ...user, onboarding_completed: onboardingCompleted }
                : user;
            localStorage.setItem('user', JSON.stringify(nextUser));
        }
        if (onboardingCompleted === true) {
            localStorage.setItem('onboarding_completed', 'true');
        } else if (onboardingCompleted === false) {
            localStorage.removeItem('onboarding_completed');
        }
    } catch (_) {}
}

/**
 * Persists an authenticated session across localStorage, AndroidBridge, IndexedDB,
 * CacheStorage, and the first-party HttpOnly session cookie (/api/auth/session).
 */
export async function persistSessionOnDevice(session: AuthSessionPayload): Promise<void> {
    if (typeof window === 'undefined') return;

    const token = normalizeAuthValue(session.token);
    const userId = normalizeAuthValue(session.userId || session.user?.id || session.user?.userId);
    const onboardingCompleted = resolveOnboardingCompletedFlag(session.user, session.onboardingCompleted);
    const storedUser = session.user
        ? (typeof onboardingCompleted === 'boolean' ? { ...session.user, onboarding_completed: onboardingCompleted } : session.user)
        : undefined;

    hasCheckedCrossOriginCookieInTab = false;
    clearExplicitLogoutFlag();
    hydrateLocalStorageSession(token, userId, storedUser, onboardingCompleted);
    syncNativeBridgeSession(token, userId);

    const backupPayload: AuthSessionPayload = {
        token: token || null,
        userId: userId || null,
        user: storedUser || null,
        onboardingCompleted,
    };

    const tasks: Promise<any>[] = [
        writeIndexedDbSession(backupPayload),
        writeCacheStorageSession(backupPayload),
    ];
    if (token && syncedSessionTokenInTab !== token) {
        syncedSessionTokenInTab = token;
        tasks.push(postServerSessionCookie(token));
    }

    await Promise.allSettled(tasks);
}

export async function clearPersistentAuthStorage(options?: { markLoggedOut?: boolean }): Promise<void> {
    if (typeof window === 'undefined') return;
    authMutationEpoch += 1;
    inFlightSessionRestore = null;
    inFlightSessionRecovery = null;
    syncedSessionTokenInTab = null;
    hasCheckedCrossOriginCookieInTab = false;
    storyFeedCache = null;
    profileDetailsCache.clear();
    inFlightGets.clear();

    if (options?.markLoggedOut !== false) {
        markExplicitLogout();
    }

    try {
        ['token', 'userId', 'user', 'onboarding_completed'].forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
    syncNativeBridgeSession(null, null);

    await Promise.allSettled([
        writeIndexedDbSession(null),
        writeCacheStorageSession(null),
        deleteServerSessionCookie(),
    ]);
}

/**
 * Performs a complete, race-free logout across backend cookies, first-party HttpOnly cookie,
 * native AndroidBridge, IndexedDB, CacheStorage, and localStorage.
 * Always marks an explicit logout flag so /login never auto-restores a stale session or redirects to /onboarding.
 */
export async function performClientLogout(extraLocalKeys: string[] = []): Promise<void> {
    if (typeof window === 'undefined') return;
    markExplicitLogout();
    const currentToken = normalizeAuthValue((() => {
        try { return localStorage.getItem('token'); } catch { return null; }
    })()) || readNativeBridgeToken();

    const baseUrl = getApiUrl();
    const { signal, cleanup } = createTimeoutController(3000);
    const backendLogoutPromise = fetch(`${baseUrl}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : {},
        signal,
    }).catch(() => {}).finally(cleanup);

    try {
        extraLocalKeys.forEach((key) => localStorage.removeItem(key));
    } catch (_) {}

    await Promise.allSettled([
        backendLogoutPromise,
        clearPersistentAuthStorage({ markLoggedOut: true }),
    ]);
}

/**
 * Builds a one-tap `lifepartner://auth-callback?...` deep link for signed-in mobile
 * browser users so opening the installed Play Store APK signs them in automatically.
 */
export function buildNativeAppAuthHandoffUrl(nextPath?: string): string | null {
    if (typeof window === 'undefined') return null;
    try {
        const token = normalizeAuthValue(localStorage.getItem('token')) || readNativeBridgeToken();
        if (!token) return null;

        const userStr = localStorage.getItem('user');
        let parsedUser: any = null;
        if (userStr) {
            try { parsedUser = JSON.parse(userStr); } catch (_) {}
        }

        const userId = normalizeAuthValue(localStorage.getItem('userId'))
            || normalizeAuthValue(parsedUser?.id || parsedUser?.userId);
        const dest = nextPath || resolveAuthenticatedRedirectPath(localStorage.getItem('onboarding_completed'), userStr);

        const params = new URLSearchParams({
            token,
            next: dest,
        });
        if (userId) params.set('userId', userId);
        if (parsedUser) {
            const compactUser = {
                id: userId || parsedUser.id,
                name: parsedUser.name || parsedUser.full_name,
                email: parsedUser.email,
                gender: parsedUser.gender,
                age: parsedUser.age,
                onboarding_completed: parsedUser.onboarding_completed,
            };
            params.set('user', JSON.stringify(compactUser));
        }

        return `lifepartner://auth-callback?${params.toString()}`;
    } catch (_) {
        return null;
    }
}

/**
 * Restores a persisted login session across Mobile WebView / PWA / Web if localStorage was evicted,
 * checking localStorage, AndroidBridge, IndexedDB, CacheStorage, same-origin HttpOnly cookie (/api/auth/session),
 * and cross-origin cookie renewal (/auth/token). Only returns a session when a valid token is present.
 */
export async function restorePersistentAuthSession(baseUrl = getApiUrl()): Promise<{ token: string | null; userId: string | null; user?: any } | null> {
    if (typeof window === 'undefined') return null;
    if (hasExplicitLogoutFlag()) {
        const activeLocalToken = normalizeAuthValue((() => {
            try { return localStorage.getItem('token'); } catch { return null; }
        })());
        if (!activeLocalToken) return null;
    }
    if (inFlightSessionRestore) return inFlightSessionRestore;

    const opEpoch = authMutationEpoch;

    inFlightSessionRestore = (async () => {
        let tok: string | null = null;
        let uid: string | null = null;
        let cachedUser: any = null;
        let onboardingFlag: boolean | undefined = undefined;

        try {
            tok = normalizeAuthValue(localStorage.getItem('token'));
            uid = normalizeAuthValue(localStorage.getItem('userId'));
            const userStr = localStorage.getItem('user');
            if (userStr) {
                try {
                    cachedUser = JSON.parse(userStr);
                    if (!uid) uid = normalizeAuthValue(cachedUser?.id || cachedUser?.userId);
                    if (typeof cachedUser?.onboarding_completed === 'boolean') {
                        onboardingFlag = cachedUser.onboarding_completed;
                    }
                } catch (_) {}
            }
            if (localStorage.getItem('onboarding_completed') === 'true') {
                onboardingFlag = true;
            }
        } catch (_) {}

        const hadLocalSession = Boolean(tok && uid);

        if (!tok || !uid) {
            const bridgeSession = readNativeBridgeSession();
            if (!tok) tok = bridgeSession.token;
            if (!uid) uid = bridgeSession.userId;
        }

        if (!tok || !uid || !cachedUser) {
            const [idbRes, cacheRes] = await Promise.allSettled([
                readIndexedDbSession(),
                readCacheStorageSession(),
            ]);
            const idb = idbRes.status === 'fulfilled' ? idbRes.value : null;
            const cache = cacheRes.status === 'fulfilled' ? cacheRes.value : null;

            for (const src of [idb, cache]) {
                if (!src) continue;
                if (!tok) tok = normalizeAuthValue(src.token);
                if (!uid) uid = normalizeAuthValue(src.userId || src.user?.id);
                if (!cachedUser && src.user) cachedUser = src.user;
                if (onboardingFlag === undefined && typeof src.onboardingCompleted === 'boolean') {
                    onboardingFlag = src.onboardingCompleted;
                }
            }
        }

        if (opEpoch !== authMutationEpoch || (hasExplicitLogoutFlag() && !tok)) {
            return null;
        }

        const resolvedOnboarding = resolveOnboardingCompletedFlag(cachedUser, onboardingFlag);
        if (tok || uid) {
            hydrateLocalStorageSession(tok, uid, cachedUser, resolvedOnboarding);
            if (tok) syncNativeBridgeSession(tok, uid);
        }

        if (tok && uid) {
            if (!hadLocalSession) {
                await persistSessionOnDevice({
                    token: tok,
                    userId: uid,
                    user: cachedUser,
                    onboardingCompleted: resolvedOnboarding,
                });
            } else if (syncedSessionTokenInTab !== tok) {
                persistSessionOnDevice({
                    token: tok,
                    userId: uid,
                    user: cachedUser,
                    onboardingCompleted: resolvedOnboarding,
                }).catch(() => {});
            }
            return { token: tok, userId: uid, user: cachedUser };
        }

        // Same-origin HttpOnly cookie restore (succeeds inside Android WebView even when third-party cookies are blocked)
        const serverSession = await fetchServerSessionCookie();
        if (opEpoch !== authMutationEpoch || hasExplicitLogoutFlag()) {
            return null;
        }
        if (serverSession?.token) {
            const mergedUser = serverSession.user || cachedUser || null;
            const nextUid = serverSession.userId || uid || normalizeAuthValue(mergedUser?.id);
            const nextOnboarding = resolveOnboardingCompletedFlag(mergedUser, onboardingFlag);
            await persistSessionOnDevice({
                token: serverSession.token,
                userId: nextUid,
                user: mergedUser,
                onboardingCompleted: nextOnboarding,
            });
            return { token: serverSession.token, userId: nextUid, user: mergedUser };
        }

        // Cross-origin backend cookie / backup-token exchange via /auth/token
        if (tok || !hasCheckedCrossOriginCookieInTab) {
            hasCheckedCrossOriginCookieInTab = true;
            const { signal, cleanup } = createTimeoutController(6000);
            try {
                const res = await fetch(`${baseUrl}/auth/token`, {
                    credentials: 'include',
                    headers: tok ? { Authorization: `Bearer ${tok}` } : {},
                    signal,
                });
                if (opEpoch !== authMutationEpoch || hasExplicitLogoutFlag()) {
                    return null;
                }
                if (res.ok) {
                    const data = await res.json().catch(() => null);
                    const nextToken = normalizeAuthValue(data?.token) || tok;
                    if (nextToken) {
                        const mergedUser = data?.user || cachedUser || null;
                        const nextUid = normalizeAuthValue(data?.userId || mergedUser?.id) || uid;
                        const nextOnboarding = resolveOnboardingCompletedFlag(mergedUser, onboardingFlag);
                        await persistSessionOnDevice({
                            token: nextToken,
                            userId: nextUid,
                            user: mergedUser,
                            onboardingCompleted: nextOnboarding,
                        });
                        return { token: nextToken, userId: nextUid, user: mergedUser };
                    }
                }
            } catch (_) {
            } finally {
                cleanup();
            }
        }

        // Never return an unauthenticated (tokenless) session; redirect gates require a valid token.
        return tok ? { token: tok, userId: uid, user: cachedUser } : null;
    })().finally(() => {
        if (opEpoch === authMutationEpoch) {
            inFlightSessionRestore = null;
        }
    });

    return inFlightSessionRestore;
}

async function attemptSessionTokenRecovery(baseUrl: string): Promise<{ token: string | null; explicitlyInvalid: boolean }> {
    if (typeof window === 'undefined') return { token: null, explicitlyInvalid: false };
    if (hasExplicitLogoutFlag()) return { token: null, explicitlyInvalid: true };
    if (inFlightSessionRecovery) return inFlightSessionRecovery;

    const opEpoch = authMutationEpoch;

    inFlightSessionRecovery = (async () => {
        let candidateToken: string | null = readNativeBridgeToken();
        let candidateUserId: string | null = readNativeBridgeSession().userId;
        let candidateUser: any = null;
        let explicitlyInvalid = false;
        let hadTransientError = false;

        try {
            const [idbRes, cacheRes] = await Promise.allSettled([
                readIndexedDbSession(),
                readCacheStorageSession(),
            ]);
            const idb = idbRes.status === 'fulfilled' ? idbRes.value : null;
            const cache = cacheRes.status === 'fulfilled' ? cacheRes.value : null;
            for (const src of [idb, cache]) {
                if (!src) continue;
                if (!candidateToken) candidateToken = normalizeAuthValue(src.token);
                if (!candidateUserId) candidateUserId = normalizeAuthValue(src.userId || src.user?.id);
                if (!candidateUser && src.user) candidateUser = src.user;
            }
        } catch (_) {}

        if (opEpoch !== authMutationEpoch || hasExplicitLogoutFlag()) {
            return { token: null, explicitlyInvalid: true };
        }

        const serverSession = await fetchServerSessionCookie();
        if (opEpoch !== authMutationEpoch || hasExplicitLogoutFlag()) {
            return { token: null, explicitlyInvalid: true };
        }
        if (serverSession?.token) {
            await persistSessionOnDevice({
                token: serverSession.token,
                userId: serverSession.userId || candidateUserId,
                user: serverSession.user || candidateUser,
            });
            return { token: serverSession.token, explicitlyInvalid: false };
        }
        if (serverSession?.unauthorized) explicitlyInvalid = true;
        if (serverSession?.transientError) hadTransientError = true;

        const { signal, cleanup } = createTimeoutController(6000);
        try {
            const res = await fetch(`${baseUrl}/auth/token`, {
                credentials: 'include',
                headers: candidateToken ? { Authorization: `Bearer ${candidateToken}` } : {},
                signal,
            });
            if (opEpoch !== authMutationEpoch || hasExplicitLogoutFlag()) {
                return { token: null, explicitlyInvalid: true };
            }
            if (res.ok) {
                const data = await res.json().catch(() => null);
                const recoveredToken = normalizeAuthValue(data?.token);
                if (recoveredToken) {
                    await persistSessionOnDevice({
                        token: recoveredToken,
                        userId: normalizeAuthValue(data?.userId || data?.user?.id) || candidateUserId,
                        user: data?.user || candidateUser,
                    });
                    return { token: recoveredToken, explicitlyInvalid: false };
                }
            }
            if (res.status === 401 || res.status === 403) {
                return { token: null, explicitlyInvalid: true };
            }
            if (res.status >= 500) {
                return { token: null, explicitlyInvalid: false };
            }
        } catch (_) {
            hadTransientError = true;
            return { token: null, explicitlyInvalid: false };
        } finally {
            cleanup();
        }

        return { token: null, explicitlyInvalid: explicitlyInvalid && !hadTransientError };
    })().finally(() => {
        if (opEpoch === authMutationEpoch) {
            inFlightSessionRecovery = null;
        }
    });

    return inFlightSessionRecovery;
}

export async function fetchAPI(endpoint: string, options: RequestInit = {}, retries = 1): Promise<any> {
    const baseUrl = getApiUrl();
    let token = typeof window !== 'undefined' ? normalizeAuthValue(localStorage.getItem('token')) : null;
    if (!token) {
        token = readNativeBridgeToken();
        if (token && typeof window !== 'undefined') {
            try { localStorage.setItem('token', token); } catch (_) {}
        }
    }
    if (!token && typeof window !== 'undefined') {
        const skipPreRestore = /^\/(auth\/(login|logout|register|google|verify-otp|reset-password|forgot-password|token)|analytics\/|health|interactions\/beta-tester)/.test(endpoint);
        if (!skipPreRestore) {
            const restored = await restorePersistentAuthSession(baseUrl).catch(() => null);
            token = restored?.token || null;
        }
    }
    const method = (options.method || 'GET').toUpperCase();

    // Deduplicate concurrent identical GET requests (eliminates startup & modal waterfalls)
    if (method === 'GET' && !options.signal) {
        const dedupeKey = `${baseUrl}${endpoint}:${token || 'anon'}`;
        const existing = inFlightGets.get(dedupeKey);
        if (existing) return existing;

        const reqPromise = executeFetchAPI(endpoint, options, retries, token, baseUrl, false).finally(() => {
            inFlightGets.delete(dedupeKey);
        });
        inFlightGets.set(dedupeKey, reqPromise);
        return reqPromise;
    }

    return executeFetchAPI(endpoint, options, retries, token, baseUrl, false);
}

async function executeFetchAPI(endpoint: string, options: RequestInit, retries: number, token: string | null, baseUrl: string, hasRetriedAuth = false): Promise<any> {
    const headers: any = {
        ...options.headers,
    };

    if (!(options.body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
    }

    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    let res: Response;
    try {
        res = await fetch(`${baseUrl}${endpoint}`, {
            ...options,
            headers,
            credentials: 'include',
        });
    } catch (netErr: any) {
        if (retries > 0 && (!options.method || options.method === 'GET')) {
            await new Promise(r => setTimeout(r, 1200));
            return executeFetchAPI(endpoint, options, retries - 1, token, baseUrl);
        }
        console.error(`[API Network Error] on ${endpoint}:`, netErr);
        throw new Error("Unable to connect to the server. Please check your internet connection or try again in a few seconds.");
    }

    if (res.status === 413) {
        throw new Error("The file is too large! Please upload a smaller file (under 15MB).");
    }

    if (res.status === 429) {
        throw new Error("Server is experiencing high traffic. Please wait a moment and try again.");
    }

    let data;
    const contentType = res.headers.get("content-type");
    if (contentType && contentType.indexOf("application/json") !== -1) {
        data = await res.json();
    } else {
        const text = await res.text();
        throw new Error(`API Error ${res.status}: ${text.substring(0, 100)}`);
    }

    if (res.status === 401) {
        const isAuthEndpoint = /^\/auth\/(login|logout|register|google|verify-otp|reset-password|forgot-password|token)/.test(endpoint);
        if (isAuthEndpoint) {
            throw new Error(data?.message || data?.error || 'Authentication failed.');
        }

        if (!hasRetriedAuth && typeof window !== 'undefined') {
            const recovery = await attemptSessionTokenRecovery(baseUrl);
            if (recovery.token) {
                return executeFetchAPI(endpoint, options, retries, recovery.token, baseUrl, true);
            }
            if (!recovery.explicitlyInvalid) {
                throw new Error('Could not verify your session right now. Please check your connection and try again.');
            }
        }
        if (typeof window !== 'undefined') {
            console.warn("Session expired. Clearing credentials and redirecting to login.");
            await clearPersistentAuthStorage();
            const p = window.location.pathname || '';
            if (p !== '/login' && p !== '/register' && p !== '/' && p !== '/native-app') {
                window.location.href = '/login';
            }
        }
        throw new Error('Session Expired. Please login again.');
    }

    if (!res.ok) {
        const apiErr: any = new Error(data.message || data.error || `API Request Failed: ${res.status}`);
        apiErr.code = data.error;
        apiErr.data = data;
        throw apiErr;
    }
    return data;
}

export const api = {
    auth: {
        register: (data: any) => fetchAPI('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
        login: (data: any) => fetchAPI('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
        logout: () => fetchAPI('/auth/logout', { method: 'POST' }),
        sendOtp: (mobile: string) => fetchAPI('/auth/send-otp', { method: 'POST', body: JSON.stringify({ mobile }) }),
        verifyOtp: (payload: { email: string, otp: string }) => fetchAPI('/auth/verify-otp', { method: 'POST', body: JSON.stringify(payload) }),
        resendOtp: (email: string) => fetchAPI('/auth/resend-otp', { method: 'POST', body: JSON.stringify({ email }) }),
        getToken: () => fetchAPI('/auth/token'),
    },
    profile: {
        getPublicFeatured: () => fetchAPI('/profile/public/featured'),
        updatePrompt: (payload: any) => fetchAPI('/profile/prompt', { method: 'POST', body: JSON.stringify(payload) }),
        getMe: () => fetchAPI('/profile/me'),
        updateProfile: async (data: any) => {
            const res = await fetchAPI('/profile/me', { method: 'PUT', body: JSON.stringify(data) });
            try { localStorage.removeItem('matches_cache_v2'); } catch {}
            return res;
        },
        uploadStory: (formData: FormData, idempotencyKey?: string) => {
            storyFeedCache = null;
            const headers: Record<string, string> = {};
            if (idempotencyKey) {
                headers['Idempotency-Key'] = idempotencyKey;
            }
            return fetchAPI('/profile/stories', {
                method: 'POST',
                headers,
                body: formData instanceof FormData ? formData : JSON.stringify(formData)
            });
        },
        toggleMute: (targetId: string) => fetchAPI(`/profile/mute/${targetId}`, { method: 'POST' }),
        getById: async (id: string, forceRefresh = false) => {
            const now = Date.now();
            const cached = profileDetailsCache.get(id);
            if (!forceRefresh && cached && (now - cached.timestamp < 120000)) {
                return cached.data;
            }
            const data = await fetchAPI(`/profile/${id}`, forceRefresh ? { cache: 'no-store' } : {});
            if (data && data.id) {
                profileDetailsCache.set(id, { data, timestamp: now });
            }
            return data;
        },
        setCachedProfile: (profile: any) => {
            if (profile && (profile.id || profile.userId)) {
                // Never poison profile cache with blurred/redacted snapshots that lack real photos
                if (profile.isBlurred) return;
                const id = profile.id || profile.userId;
                profileDetailsCache.set(id, { data: profile, timestamp: Date.now() });
            }
        },
        invalidate: (id?: string) => {
            if (id) {
                profileDetailsCache.delete(id);
            } else {
                profileDetailsCache.clear();
            }
            if (typeof window !== 'undefined') {
                try { localStorage.removeItem('matches_cache_v2'); } catch {}
                try { localStorage.removeItem('connections_cache_v2'); } catch {}
            }
        },
        getStoryFeed: async (forceRefresh = false) => {
            const now = Date.now();
            if (!forceRefresh && storyFeedCache && (now - storyFeedCache.timestamp < 30000)) {
                return storyFeedCache.data;
            }
            const data = await fetchAPI('/profile/stories/feed');
            storyFeedCache = { data, timestamp: now };
            return data;
        },
        getStoryArchive: () => fetchAPI('/profile/stories/archive'),
        likeStory: (targetUserId: string, storyId: string, liked: boolean) => fetchAPI(`/profile/stories/${targetUserId}/${storyId}/like`, { method: 'POST', body: JSON.stringify({ liked }) }),
        reactToStory: (targetUserId: string, storyId: string, emoji: string) => fetchAPI(`/profile/stories/${targetUserId}/${storyId}/react`, { method: 'POST', body: JSON.stringify({ emoji }) }),
        respondToStorySticker: (targetUserId: string, storyId: string, payload: { stickerId?: string; stickerType: 'question' | 'slider'; value: string }) =>
            fetchAPI(`/profile/stories/${targetUserId}/${storyId}/sticker-response`, { method: 'POST', body: JSON.stringify(payload) }),
        toggleStoryHighlight: (storyId: string, title?: string) => fetchAPI(`/profile/stories/${storyId}/highlight`, { method: 'POST', body: title ? JSON.stringify({ title }) : undefined }),
        deleteStory: (storyId: string) => {
            storyFeedCache = null;
            return fetchAPI(`/profile/stories/${storyId}`, { method: 'DELETE' });
        },
        trackStoryView: (targetUserId: string, storyId: string) => fetchAPI(`/profile/stories/${targetUserId}/${storyId}/view`, { method: 'POST' }),
        uploadVoiceBio: (formData: FormData) => fetchAPI('/profile/voice-bio', {
            method: 'POST',
            body: formData,
            headers: {}
        }),
        deactivateAccount: (days: number) => fetchAPI('/profile/deactivate', { method: 'POST', body: JSON.stringify({ days }) }),
        deleteAccount: () => fetchAPI('/profile/me', { method: 'DELETE' }),
        toggleLiveLocation: (enabled: boolean, coords?: { lat?: number; lng?: number; city?: string; state?: string; country?: string }) =>
            fetchAPI('/profile/live-location', {
                method: 'POST',
                body: JSON.stringify({ enabled, ...(coords || {}) })
            }),
    },
    matches: {
        getAll: (
            page: number = 1,
            limit: number = 24,
            opts?: { scope?: 'all' | 'nearby' | 'country' | 'international'; country?: string; lat?: number; lng?: number }
        ) => {
            const params = new URLSearchParams();
            params.set('page', String(page));
            params.set('limit', String(limit));
            if (opts?.scope && opts.scope !== 'all') params.set('scope', opts.scope);
            if (opts?.country) params.set('country', opts.country);
            if (opts?.lat !== undefined && Number.isFinite(opts.lat)) params.set('lat', String(opts.lat));
            if (opts?.lng !== undefined && Number.isFinite(opts.lng)) params.set('lng', String(opts.lng));
            return fetchAPI(`/matches/recommendations?${params.toString()}`);
        },
        getOnlineNow: () => fetchAPI('/matches/online-now'),
        getMapUsers: () => fetchAPI('/matches/map-users'),
        search: (query: string, filters?: any) => fetchAPI('/matches/search', {
            method: 'POST',
            body: JSON.stringify({ query, ...(filters ? { filters } : {}) })
        }),
        runSimulation: (matchId: string) => fetchAPI(`/matches/${matchId}/simulation`, { method: 'POST' }),
        getPublicPreviews: (category: string, value: string) => fetchAPI(`/matches/public-preview?category=${category}&value=${value}`),
    },
    interactions: {
        searchYoutubeVideo: (query: string) => fetchAPI(`/interactions/youtube-search?q=${encodeURIComponent(query)}`),
        getRequests: () => fetchAPI('/interactions/requests'),
        getUnreadCount: () => fetchAPI('/interactions/unread-count'),
        getCounts: () => fetchAPI('/interactions/counts'), // Fast: requestCount + unreadMessages in one shot
        getConnections: () => fetchAPI('/interactions/connections'),
        acceptRequest: async (id: string) => {
            const res = await fetchAPI(`/interactions/requests/${id}/accept`, { method: 'POST' });
            api.profile.invalidate(res?.partner?.id);
            return res;
        },
        declineRequest: async (id: string) => {
            const res = await fetchAPI(`/interactions/requests/${id}/decline`, { method: 'POST' });
            api.profile.invalidate();
            return res;
        },
        sendInterest: async (toUserId: string) => {
            const res = await fetchAPI('/interactions/interest', {
                method: 'POST',
                body: JSON.stringify({ toUserId })
            });
            api.profile.invalidate(toUserId);
            return res;
        },
        revokeInterest: async (toUserId: string) => {
            const res = await fetchAPI(`/interactions/interest/${toUserId}`, { method: 'DELETE' });
            api.profile.invalidate(toUserId);
            return res;
        },
        sendLike: (toUserId: string) => fetchAPI('/interactions/like', {
            method: 'POST',
            body: JSON.stringify({ toUserId })
        }),
        revokeLike: (toUserId: string) => fetchAPI(`/interactions/like/${toUserId}`, { method: 'DELETE' }),
        deleteConnection: async (id: string) => {
            const res = await fetchAPI(`/interactions/connections/${id}`, { method: 'DELETE' });
            api.profile.invalidate();
            return res;
        },
        contact: (data: any) => fetchAPI('/interactions/contact', { method: 'POST', body: JSON.stringify(data) }),
        whoLikedMe: () => fetchAPI('/interactions/who-liked-me'),
        getVisitors: () => fetchAPI('/interactions/visitors'),
        recordView: (targetId: string) => fetchAPI('/interactions/view', { method: 'POST', body: JSON.stringify({ targetId }) }),
        reportUser: (reportedId: string, reason: string, details: string) => fetchAPI('/reports', {
            method: 'POST',
            body: JSON.stringify({ reportedId, reason, details })
        }),
        blockUser: async (blockedId: string) => {
            const res = await fetchAPI('/interactions/block', {
                method: 'POST',
                body: JSON.stringify({ blockedId })
            });
            api.profile.invalidate(blockedId);
            return res;
        },
        unblockUser: async (blockedId: string) => {
            const res = await fetchAPI(`/interactions/block/${blockedId}`, {
                method: 'DELETE'
            });
            api.profile.invalidate(blockedId);
            return res;
        },
        getBlockedUsers: () => fetchAPI('/interactions/blocked'),
        sendDirectMessage: async (toUserId: string, text: string) => {
            const res = await fetchAPI('/interactions/direct', {
                method: 'POST',
                body: JSON.stringify({ toUserId, text })
            });
            api.profile.invalidate(toUserId);
            return res;
        },
        requestPhoto: (toUserId: string) => fetchAPI('/interactions/photo-request', {
            method: 'POST',
            body: JSON.stringify({ toUserId })
        }),
    },
    chat: {
        getHistory: (connectionId: string) => fetchAPI(`/messages/${connectionId}/history`),
        clearHistory: (connectionId: string, mode: 'me' | 'everyone' = 'me') => fetchAPI(`/messages/${connectionId}/history?mode=${mode}`, { 
            method: 'DELETE',
            body: JSON.stringify({ mode })
        }),
        sendMessage: (connectionId: string, text: string, replyToId?: string, isIncognito?: boolean, isDisappearing?: boolean) => fetchAPI(`/messages/${connectionId}/send`, {
            method: 'POST',
            body: JSON.stringify({ text, replyToId, isIncognito: isIncognito || isDisappearing, isDisappearing: isIncognito || isDisappearing })
        }),
        reactToMessage: (messageId: string, emoji: string) => fetchAPI(`/messages/${messageId}/react`, {
            method: 'POST',
            body: JSON.stringify({ emoji })
        }),
        likeMessage: (messageId: string) => fetchAPI(`/messages/${messageId}/like`, { method: 'POST' }),
        markRead: (connectionId: string) => fetchAPI(`/messages/${connectionId}/read`, { method: 'POST' }),
        uploadMedia: (file: File, onProgress?: (percent: number) => void): Promise<any> => {
            return new Promise((resolve, reject) => {
                const formData = new FormData();
                formData.append('file', file);
                const token = (typeof window !== 'undefined' ? normalizeAuthValue(localStorage.getItem('token')) : null) || readNativeBridgeToken();

                const xhr = new XMLHttpRequest();
                const baseUrl = getApiUrl();
                xhr.open('POST', `${baseUrl}/messages/upload-media`);
                xhr.withCredentials = true;

                if (token) {
                    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
                }

                xhr.upload.onprogress = (event) => {
                    if (event.lengthComputable && onProgress) {
                        const percentComplete = Math.round((event.loaded / event.total) * 100);
                        onProgress(percentComplete);
                    }
                };

                xhr.onload = () => {
                    let data = {};
                    try {
                        data = JSON.parse(xhr.responseText);
                    } catch (e) {
                        data = {};
                    }

                    if (xhr.status >= 200 && xhr.status < 300) {
                        resolve(data);
                    } else {
                        const errData = data as any;
                        const errorMsg = errData.details ? `${errData.error}: ${errData.details}` : (errData.error || 'Upload failed');
                        reject(new Error(errorMsg));
                    }
                };

                xhr.onerror = () => {
                    reject(new Error('Network error during upload'));
                };

                xhr.send(formData);
            });
        },
        deleteMessage: (messageId: string, mode: 'me' | 'everyone') => fetchAPI(`/messages/${messageId}?mode=${mode}`, {
            method: 'DELETE',
            body: JSON.stringify({ mode })
        })
    },
    games: {
        start: (partnerId: string) => fetchAPI('/games/start', { method: 'POST', body: JSON.stringify({ partnerId }) }),
        startScenario: (partnerId: string) => fetchAPI('/games/scenario/start', { method: 'POST', body: JSON.stringify({ partnerId }) }),
        submitAnswer: (gameId: string, questionId: number, optionIndex: number, userId: string) => fetchAPI(`/games/${gameId}/answer`, {
            method: 'POST',
            body: JSON.stringify({ questionId, optionIndex, userId })
        })
    },
    payments: {
        getConfig: () => fetchAPI('/payments/config').catch(() => null),
        createOrder: (amount: number, type: 'COINS' | 'PREMIUM' = 'COINS', coins: number = 0, provider?: 'cashfree' | 'razorpay' | 'paypal') =>
            fetchAPI('/payments/create-order', { method: 'POST', body: JSON.stringify({ amount, type, coins, ...(provider ? { provider } : {}) }) }),
        verifyPayment: (payload: any) => fetchAPI('/payments/verify', { method: 'POST', body: JSON.stringify(payload) })
    },
    notifications: {
        register: (token: string, platform: string) => fetchAPI('/notifications/register', {
            method: 'POST',
            body: JSON.stringify({ token, platform })
        }),
        registerSubscription: (subscription: any, platform: string = 'webpush') => fetchAPI('/notifications/register', {
            method: 'POST',
            body: JSON.stringify({ subscription, platform })
        }),
        getConfig: () => fetchAPI('/notifications/config').catch(() => null),
        unregister: (token?: string) => fetchAPI('/notifications/unregister', {
            method: 'DELETE',
            body: JSON.stringify(token ? { token } : {})
        }),
        getAll: () => fetchAPI('/notifications'),
        markRead: (id: string) => fetchAPI(`/notifications/${id}/read`, { method: 'PUT' }),
        markAllRead: () => fetchAPI('/notifications/read-all', { method: 'PUT' }),
        remove: (id: string) => fetchAPI(`/notifications/${id}`, { method: 'DELETE' })
    },

    wallet: {
        getBalance: () => fetchAPI('/wallet/balance'),
        sendGift: (toUserId: string, giftId: string, cost: number, idempotencyKey?: string) => fetchAPI('/wallet/gift', {
            method: 'POST',
            headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
            body: JSON.stringify({ toUserId, giftId, cost })
        }),
        boostProfile: (idempotencyKey?: string) => fetchAPI('/wallet/boost', {
            method: 'POST',
            headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined
        }),
        claimSparkReward: () => fetchAPI('/wallet/spark/claim', { method: 'POST' }),
        claimAdReward: (rewardType: 'coins' | 'direct_message' | 'media_pass') => fetchAPI('/wallet/ad-reward', {
            method: 'POST',
            body: JSON.stringify({ rewardType })
        })
    },
    ai: {
        getIcebreaker: (targetUserId: string) => fetchAPI('/ai/icebreaker', {
            method: 'POST',
            body: JSON.stringify({ userId: typeof window !== 'undefined' ? localStorage.getItem('userId') : null, targetUserId })
        }),
        chat: (message: string, history: any[]) => fetchAPI('/ai/chat', {
            method: 'POST',
            body: JSON.stringify({ message, history })
        }),
        profileRoast: () => fetchAPI('/ai/profile-roast', { method: 'POST' }),
        getGuruQuestions: (lang: string = 'en-IN') => fetchAPI(`/ai/guru-interview/questions?lang=${encodeURIComponent(lang)}`),
        getGuruWarmReply: (question: string, answer: string, opts?: { includeAudio?: boolean; voice?: string; lang?: string }) =>
            fetchAPI('/ai/guru-interview/reply', {
                method: 'POST',
                body: JSON.stringify({ question, answer, ...(opts || {}) })
            }),
        synthesizeGuruVoice: async (text: string, voice: string = 'Aoede', lang: string = 'en-IN'): Promise<Blob | null> => {
            try {
                const token = typeof window !== 'undefined' ? (localStorage.getItem('token') || sessionStorage.getItem('token')) : null;
                const resp = await fetch(`${API_URL}/ai/guru-tts`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    credentials: 'include',
                    body: JSON.stringify({ text, voice, lang }),
                });
                if (!resp.ok) {
                    console.warn(`[GuruTTS] HTTP ${resp.status}`);
                    return null;
                }
                const ct = resp.headers.get('content-type') || '';
                if (!ct.includes('audio')) {
                    console.warn(`[GuruTTS] Unexpected Content-Type: ${ct}`);
                    return null;
                }
                const buf = await resp.arrayBuffer();
                if (buf.byteLength < 200) return null;
                const mimeType = ct.split(';')[0].trim() || 'audio/mpeg';
                return new Blob([buf], { type: mimeType });
            } catch (err: any) {
                console.warn('[GuruTTS] Fetch failed:', err?.message || err);
                return null;
            }
        },
        extractGuruProfile: (answers: Array<{ questionId: string; question?: string; answer: string }>) =>
            fetchAPI('/ai/guru-interview/extract', {
                method: 'POST',
                body: JSON.stringify({ answers })
            }),
        saveGuruProfile: (profile: any, traits?: any) =>
            fetchAPI('/ai/guru-interview/save', {
                method: 'POST',
                body: JSON.stringify({ profile, traits })
            }),
        reportResponse: (content: string, reason: string = 'Inappropriate AI Content', details?: string) => fetchAPI('/ai/report', {
            method: 'POST',
            body: JSON.stringify({ content, reason, details })
        })
    },
    calls: {
        getIceServers: () => fetchAPI('/calls/ice-servers'),
        getPending: () => fetchAPI('/calls/pending'),
        getHistory: () => fetchAPI('/calls/history'),
        log: (data: any) => fetchAPI('/calls/log', { method: 'POST', body: JSON.stringify(data) }),
        buzz: (receiverId: string, type: 'audio' | 'video' = 'video') => fetchAPI('/calls/buzz', {
            method: 'POST',
            body: JSON.stringify({ receiverId, type })
        })
    },
    admin: {
        getStats: () => fetchAPI('/admin/stats'),
        getUsers: (params: any = {}) => {
            const qs = new URLSearchParams(params).toString();
            return fetchAPI(`/admin/users?${qs}`);
        },
        getTransactions: (params: any = {}) => {
            const qs = new URLSearchParams(params).toString();
            return fetchAPI(`/admin/transactions?${qs}`);
        },
        getReports: () => fetchAPI('/admin/reports'),
        banUser: (userId: string, ban: boolean) => fetchAPI('/admin/ban', {
            method: 'POST',
            body: JSON.stringify({ userId, ban })
        }),
        resolveReport: (reportId: string, status: string) => fetchAPI('/admin/resolve-report', {
            method: 'POST',
            body: JSON.stringify({ reportId, status })
        }),
        sendCampaign: (body: { type: string; inviteEmails?: string[] }) => fetchAPI('/admin/send-campaign', {
            method: 'POST',
            body: JSON.stringify(body)
        }),
        getPhotosPending: () => fetchAPI('/admin/photos-pending'),
        moderatePhoto: (userId: string, action: 'approve' | 'reject') => fetchAPI('/admin/moderate-photo', {
            method: 'POST',
            body: JSON.stringify({ userId, action })
        }),
        getCampaignStats: () => fetchAPI('/notifications/campaign-stats'),
        getTesters: (days: number = 14) => fetchAPI(`/admin/testers?days=${days}`),
        updateTesterStatus: (id: string, status: string, email?: string) => fetchAPI('/admin/testers/status', {
            method: 'POST',
            body: JSON.stringify({ id, email, status })
        }),
        addTester: (email: string, name?: string, status?: string) => fetchAPI('/admin/testers', {
            method: 'POST',
            body: JSON.stringify({ email, name, status })
        }),
        addTesters: (emails: string[] | string, status: string = 'pending', name?: string) => fetchAPI('/admin/testers', {
            method: 'POST',
            body: JSON.stringify({ emails, status, name })
        }),
        deleteTester: (id: string, email?: string) => {
            const qs = new URLSearchParams();
            if (id) qs.set('id', id);
            if (email) qs.set('email', email);
            return fetchAPI(`/admin/testers?${qs.toString()}`, {
                method: 'DELETE'
            });
        }
    },
    betaTesters: {
        submit: (data: { email: string; name?: string }) => fetch('/api/testers', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data)
        }).then(r => r.json()),
        list: () => fetch('/api/testers').then(r => r.json()),
        updateStatus: (id: string, status: string) => fetch('/api/testers', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, status })
        }).then(r => r.json()),
        delete: (id: string) => fetch(`/api/testers?id=${encodeURIComponent(id)}`, {
            method: 'DELETE'
        }).then(r => r.json())
    },
    events: {
        getAll: (lat?: number, lng?: number, filter?: string) => {
            const params = new URLSearchParams();
            if (lat !== undefined) params.append('lat', lat.toString());
            if (lng !== undefined) params.append('lng', lng.toString());
            if (filter) params.append('filter', filter);
            return fetchAPI(`/events?${params.toString()}`);
        },
        create: (data: any) => fetchAPI('/events', { method: 'POST', body: JSON.stringify(data) }),
        rsvp: (id: string) => fetchAPI(`/events/${id}/rsvp`, { method: 'POST' }),
        deleteEvent: (id: string) => fetchAPI(`/events/${id}`, { method: 'DELETE' }),
        editEvent: (id: string, data: any) => fetchAPI(`/events/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
        getAttendees: (id: string) => fetchAPI(`/events/${id}/attendees`),
        fixDb: () => fetchAPI('/events/fix-db')
    },
    verification: {
        getChallenge: () => fetchAPI('/verification/challenge'),
        request: (
            documentUrl?: string,
            extras?: { poseDocumentUrl?: string; challengeToken?: string }
        ) => fetchAPI('/verification/request', {
            method: 'POST',
            body: JSON.stringify({
                documentUrl,
                ...(extras?.poseDocumentUrl ? { poseDocumentUrl: extras.poseDocumentUrl } : {}),
                ...(extras?.challengeToken ? { challengeToken: extras.challengeToken } : {})
            })
        }),
        getStatus: () => fetchAPI('/verification/status'),
        getPending: () => fetchAPI('/verification/admin/pending'),
        resolve: (id: string, status: 'APPROVED' | 'REJECTED', notes?: string) => fetchAPI(`/verification/admin/${id}/resolve`, {
            method: 'POST',
            body: JSON.stringify({ status, notes })
        })
    },
    instants: {
        create: (payload: any) => fetchAPI('/instants', { method: 'POST', body: JSON.stringify(payload) }),
        getFeed: () => fetchAPI('/instants/feed'),
        getChat: (connectionId: string) => fetchAPI(`/instants/chat/${connectionId}`),
        view: (id: string) => fetchAPI(`/instants/${id}/view`, { method: 'POST' }),
        getViewers: (id: string) => fetchAPI(`/instants/${id}/viewers`),
        like: (id: string) => fetchAPI(`/instants/${id}/like`, { method: 'POST' }),
        reply: (id: string, text: string) => fetchAPI(`/instants/${id}/reply`, { method: 'POST', body: JSON.stringify({ text }) }),
        delete: (id: string) => fetchAPI(`/instants/${id}`, { method: 'DELETE' })
    },
    get: (endpoint: string) => fetchAPI(endpoint),
    post: (endpoint: string, data?: any) => fetchAPI(endpoint, {
        method: 'POST',
        body: data ? (typeof data === 'string' ? data : JSON.stringify(data)) : undefined
    }),
    delete: (endpoint: string) => fetchAPI(endpoint, { method: 'DELETE' })
};
