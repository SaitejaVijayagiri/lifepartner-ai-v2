export const getApiUrl = () => {
    const envUrl = process.env.NEXT_PUBLIC_API_URL;
    if (envUrl && !envUrl.includes('onrender.com')) {
        return envUrl;
    }
    if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
        return 'http://localhost:4000';
    }
    return 'https://lifepartner-backend-295663053086.asia-south1.run.app';
};

const API_URL = getApiUrl();

let storyFeedCache: { data: any; timestamp: number } | null = null;
const profileDetailsCache = new Map<string, { data: any; timestamp: number }>();
const inFlightGets = new Map<string, Promise<any>>();
let inFlightSessionRecovery: Promise<string | null> | null = null;

function readNativeBridgeToken(): string | null {
    if (typeof window === 'undefined') return null;
    try {
        const w = window as any;
        const bridge = w.AndroidBridge || w.androidBridge;
        if (bridge && typeof bridge.getAuthToken === 'function') {
            const t = bridge.getAuthToken();
            if (t && t !== 'null') return String(t).trim();
        }
    } catch (_) {}
    return null;
}

export async function clearPersistentAuthStorage(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
        ['token', 'userId', 'user', 'onboarding_completed'].forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
    try {
        if ('caches' in window) {
            const cache = await caches.open('auth-token');
            await cache.delete('/token');
            await cache.delete('/session.json');
        }
    } catch (_) {}
    try {
        const w = window as any;
        const bridge = w.AndroidBridge || w.androidBridge;
        if (bridge) {
            if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken('');
            if (typeof bridge.logoutUser === 'function') bridge.logoutUser();
        }
    } catch (_) {}
}

/**
 * Restores a persisted login session across Mobile WebView / PWA / Web if localStorage was evicted,
 * checking AndroidBridge, CacheStorage, and HttpOnly cookie token renewal (/auth/token).
 */
export async function restorePersistentAuthSession(baseUrl = getApiUrl()): Promise<{ token: string | null; userId: string | null } | null> {
    if (typeof window === 'undefined') return null;
    let tok: string | null = null;
    let uid: string | null = null;
    let cachedUser: any = null;

    try {
        tok = localStorage.getItem('token');
        uid = localStorage.getItem('userId');
        const userStr = localStorage.getItem('user');
        if (userStr) {
            try { cachedUser = JSON.parse(userStr); if (!uid && cachedUser?.id) uid = cachedUser.id; } catch (_) {}
        }
    } catch (_) {}

    if (!tok || tok === 'null') tok = readNativeBridgeToken();

    try {
        if ((!tok || !uid) && 'caches' in window) {
            const cache = await caches.open('auth-token');
            const sessRes = await cache.match('/session.json');
            if (sessRes) {
                const parsed = await sessRes.json().catch(() => null);
                if (parsed) {
                    if (!tok && parsed.token) tok = parsed.token;
                    if (!uid && parsed.userId) uid = parsed.userId;
                    if (!cachedUser && parsed.user) cachedUser = parsed.user;
                }
            }
            if (!tok) {
                const tokRes = await cache.match('/token');
                if (tokRes) {
                    const txt = (await tokRes.text()).trim();
                    if (txt && txt !== 'null') tok = txt;
                }
            }
        }
    } catch (_) {}

    // Persist any recovered local state back to localStorage before optional cookie refresh
    try {
        if (tok && tok !== 'null') localStorage.setItem('token', tok);
        if (uid) localStorage.setItem('userId', uid);
        if (cachedUser && !localStorage.getItem('user')) localStorage.setItem('user', JSON.stringify(cachedUser));
    } catch (_) {}

    if (tok && uid) {
        return { token: tok, userId: uid };
    }

    // Attempt cookie or backup-token exchange via /auth/token
    try {
        const res = await fetch(`${baseUrl}/auth/token`, {
            credentials: 'include',
            headers: tok ? { Authorization: `Bearer ${tok}` } : {},
        });
        if (res.ok) {
            const data = await res.json().catch(() => null);
            if (data?.token) {
                try {
                    localStorage.setItem('token', data.token);
                    if (data.userId) localStorage.setItem('userId', data.userId);
                    if ('caches' in window) {
                        const cache = await caches.open('auth-token');
                        await cache.put('/token', new Response(data.token));
                    }
                } catch (_) {}
                return { token: data.token, userId: data.userId || uid || null };
            }
        }
    } catch (_) {}

    return (tok || uid) ? { token: tok, userId: uid } : null;
}

async function attemptSessionTokenRecovery(baseUrl: string): Promise<string | null> {
    if (typeof window === 'undefined') return null;
    if (inFlightSessionRecovery) return inFlightSessionRecovery;

    inFlightSessionRecovery = (async () => {
        let candidateToken: string | null = readNativeBridgeToken();
        try {
            if (!candidateToken && 'caches' in window) {
                const cache = await caches.open('auth-token');
                const tokRes = await cache.match('/token');
                if (tokRes) {
                    const t = (await tokRes.text()).trim();
                    if (t && t !== 'null') candidateToken = t;
                }
            }
        } catch (_) {}

        try {
            const res = await fetch(`${baseUrl}/auth/token`, {
                credentials: 'include',
                headers: candidateToken ? { Authorization: `Bearer ${candidateToken}` } : {},
            });
            if (!res.ok) return null;
            const data = await res.json().catch(() => null);
            if (!data?.token) return null;

            try {
                localStorage.setItem('token', data.token);
                if (data.userId) localStorage.setItem('userId', data.userId);
                if ('caches' in window) {
                    const cache = await caches.open('auth-token');
                    await cache.put('/token', new Response(data.token));
                }
                const w = window as any;
                const bridge = w.AndroidBridge || w.androidBridge;
                if (bridge) {
                    if (typeof bridge.setAuthToken === 'function') bridge.setAuthToken(data.token);
                    if (data.userId && typeof bridge.loginUser === 'function') bridge.loginUser(data.userId);
                }
            } catch (_) {}

            return data.token as string;
        } catch {
            return null;
        }
    })().finally(() => {
        inFlightSessionRecovery = null;
    });

    return inFlightSessionRecovery;
}

export async function fetchAPI(endpoint: string, options: RequestInit = {}, retries = 1): Promise<any> {
    let token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    if (!token || token === 'null') {
        token = readNativeBridgeToken();
        if (token && typeof window !== 'undefined') {
            try { localStorage.setItem('token', token); } catch (_) {}
        }
    }
    const baseUrl = getApiUrl();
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
        const isAuthEndpoint = /^\/auth\/(login|register|google|verify-otp|reset-password|forgot-password|token)/.test(endpoint);
        if (!hasRetriedAuth && !isAuthEndpoint && typeof window !== 'undefined') {
            const recoveredToken = await attemptSessionTokenRecovery(baseUrl);
            if (recoveredToken) {
                return executeFetchAPI(endpoint, options, retries, recoveredToken, baseUrl, true);
            }
        }
        if (typeof window !== 'undefined') {
            console.warn("Session expired. Clearing credentials and redirecting to login.");
            await clearPersistentAuthStorage();
            const p = window.location.pathname || '';
            if (p !== '/login' && p !== '/register' && p !== '/') {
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
        uploadStory: (formData: FormData) => {
            storyFeedCache = null;
            return fetchAPI('/profile/stories', {
                method: 'POST',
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
                const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;

                const xhr = new XMLHttpRequest();
                const baseUrl = getApiUrl();
                xhr.open('POST', `${baseUrl}/messages/upload-media`);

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
        createOrder: (amount: number, type: 'COINS' | 'PREMIUM' = 'COINS', coins: number = 0) =>
            fetchAPI('/payments/create-order', { method: 'POST', body: JSON.stringify({ amount, type, coins }) }),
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
        sendGift: (toUserId: string, giftId: string, cost: number) => fetchAPI('/wallet/gift', {
            method: 'POST',
            body: JSON.stringify({ toUserId, giftId, cost })
        }),
        boostProfile: () => fetchAPI('/wallet/boost', { method: 'POST' }),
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
        reportResponse: (content: string, reason: string = 'Inappropriate AI Content', details?: string) => fetchAPI('/ai/report', {
            method: 'POST',
            body: JSON.stringify({ content, reason, details })
        })
    },
    calls: {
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
        request: (documentUrl?: string) => fetchAPI('/verification/request', {
            method: 'POST',
            body: JSON.stringify({ documentUrl })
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
