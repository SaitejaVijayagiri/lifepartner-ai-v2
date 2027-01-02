// Shared helpers for LifePartner AI Service Workers (sw.js & firebase-messaging-sw.js)
// Keeps API routing, auth token cache, lockscreen privacy, tab focus/reuse,
// idempotent inline replies, and offline queue flushing in a single source of truth.

(function (global) {
    const CHAT_SYNC_CHANNEL = 'lp_chat_sync';

    function getApiUrl() {
        const origin = global.location.origin;
        if (origin.includes('localhost') || origin.includes('127.0.0.1')) return 'http://localhost:4000';
        if (origin.includes('10.0.2.2')) return 'http://10.0.2.2:4000';
        return 'https://lifepartner-backend-295663053086.asia-south1.run.app';
    }

    async function getCachedAuthToken() {
        try {
            const cache = await caches.open('auth-token');
            const res = await cache.match('/token');
            return res ? await res.text() : null;
        } catch (_) {
            return null;
        }
    }

    async function isHidePreviewEnabled() {
        try {
            const cache = await caches.open('auth-token');
            const res = await cache.match('/hide-preview');
            return res ? (await res.text()) === 'true' : false;
        } catch (_) {
            return false;
        }
    }

    function generateIdempotencyKey(prefix) {
        try {
            if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
                return crypto.randomUUID();
            }
        } catch (_) {}
        return `${prefix || 'sw'}_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    }

    async function isPartnerActiveInFocusedWindow(incomingSender, clientList) {
        if (!incomingSender) return false;
        const cleanIncoming = String(incomingSender).trim().toLowerCase();

        const matchedByUrl = clientList.some(client =>
            client.focused && (
                client.url.toLowerCase().includes(`/chat/${cleanIncoming}`) ||
                client.url.toLowerCase().includes(`chatid=${cleanIncoming}`)
            )
        );
        if (matchedByUrl) return true;

        if (!clientList.some(client => client.focused)) return false;

        try {
            const cache = await caches.open('auth-token');
            const res = await cache.match('/active-chat');
            if (!res) return false;
            const activeInfo = await res.json();
            const partnerId = activeInfo?.partnerId ? String(activeInfo.partnerId).trim().toLowerCase() : '';
            const ageMs = Date.now() - Number(activeInfo?.timestamp || 0);
            return Boolean(partnerId && partnerId === cleanIncoming && ageMs >= 0 && ageMs < 2 * 60 * 60 * 1000);
        } catch (_) {
            return false;
        }
    }

    async function broadcastChatSync(payload) {
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                const channel = new BroadcastChannel(CHAT_SYNC_CHANNEL);
                channel.postMessage(payload);
                channel.close();
            }
        } catch (_) {}

        try {
            const clientList = await global.clients.matchAll({ type: 'window', includeUncontrolled: true });
            for (const client of clientList) {
                client.postMessage(payload);
            }
            return clientList;
        } catch (_) {
            return [];
        }
    }

    async function showAutoClosingNotification(title, options, autoCloseMs = 1800) {
        await global.registration.showNotification(title, options);
        if (!options.tag || autoCloseMs <= 0) return;
        await new Promise(resolve => setTimeout(resolve, autoCloseMs));
        try {
            const shown = await global.registration.getNotifications({ tag: options.tag });
            shown.forEach(n => n.close());
        } catch (_) {}
    }

    async function trackNotificationClick(notificationId, action) {
        if (!notificationId) return;
        try {
            await fetch(`${getApiUrl()}/notifications/${notificationId}/click`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: action || 'notification_body' })
            });
        } catch (_) {}
    }

    async function openOrFocusChatOrUrl(targetUrl, meta) {
        const windowClients = await global.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const targetPartnerId = meta?.partnerId ? String(meta.partnerId).trim() : '';

        for (const client of windowClients) {
            if (targetPartnerId && client.url.includes(`/chat/${targetPartnerId}`)) {
                if (meta?.focusReply) {
                    client.postMessage({ type: 'FOCUS_CHAT_REPLY', partnerId: targetPartnerId });
                }
                if ('focus' in client) return client.focus();
            }
        }

        for (const client of windowClients) {
            if (client.url.includes('/dashboard') && targetPartnerId && !meta?.forceNavigate) {
                client.postMessage({
                    type: 'OPEN_CHAT_FROM_PUSH',
                    partnerId: targetPartnerId,
                    partnerName: meta?.partnerName || '',
                    partnerPhoto: meta?.partnerPhoto || '',
                    focusReply: Boolean(meta?.focusReply),
                    targetUrl
                });
                if ('focus' in client) return client.focus();
            }
        }

        // Reuse any open same-origin window instead of spawning duplicate tabs
        const origin = global.location.origin;
        for (const client of windowClients) {
            if (client.url && client.url.startsWith(origin)) {
                if ('navigate' in client) await client.navigate(targetUrl);
                if ('focus' in client) return client.focus();
            }
        }

        if (global.clients.openWindow) {
            return global.clients.openWindow(targetUrl);
        }
    }

    async function queueOfflineAction(prefix, item) {
        const cache = await caches.open('offline-actions');
        const key = `/${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await cache.put(key, new Response(JSON.stringify(item)));
    }

    async function flushOfflineActions(logPrefix) {
        const tag = logPrefix || '[SW Sync]';
        try {
            if (!('caches' in global)) return;
            const cache = await caches.open('offline-actions');
            const keys = await cache.keys();
            if (!keys || keys.length === 0) return;

            const token = await getCachedAuthToken();
            if (!token) return;

            const headers = {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            };
            const API_URL = getApiUrl();

            for (const req of keys) {
                try {
                    const res = await cache.match(req);
                    if (!res) continue;
                    const item = await res.json();
                    const retryCount = Number(item.retryCount || 0);
                    if (retryCount >= 5) {
                        await cache.delete(req);
                        continue;
                    }

                    if (item.type === 'reply' && item.connId && item.text) {
                        const idempotencyKey = item.idempotencyKey || generateIdempotencyKey('retry');
                        const sendRes = await fetch(`${API_URL}/messages/${item.connId}/send`, {
                            method: 'POST',
                            headers: { ...headers, 'Idempotency-Key': idempotencyKey },
                            body: JSON.stringify({ text: item.text, clientMessageId: idempotencyKey })
                        });
                        if (sendRes.status === 401 || sendRes.status === 403) {
                            await cache.delete(req);
                            break;
                        }
                        if (sendRes.ok) {
                            await cache.delete(req);
                            const result = await sendRes.json().catch(() => null);
                            await fetch(`${API_URL}/messages/${item.connId}/read`, { method: 'POST', headers }).catch(() => {});
                            await broadcastChatSync({
                                type: 'SW_REPLY_SENT',
                                connId: item.connId,
                                partnerId: item.connId,
                                text: item.text,
                                message: result?.message || null,
                                timestamp: Date.now()
                            });
                            console.log(`${tag} Queued reply delivered to:`, item.connId);
                        } else {
                            await cache.put(req, new Response(JSON.stringify({ ...item, idempotencyKey, retryCount: retryCount + 1 })));
                        }
                    } else if (item.type === 'like' && item.messageId) {
                        const likeRes = await fetch(`${API_URL}/messages/${item.messageId}/like`, {
                            method: 'POST',
                            headers
                        });
                        if (likeRes.status === 401 || likeRes.status === 403) {
                            await cache.delete(req);
                            break;
                        }
                        if (likeRes.ok) {
                            await cache.delete(req);
                            console.log(`${tag} Queued like synced for message:`, item.messageId);
                        } else {
                            await cache.put(req, new Response(JSON.stringify({ ...item, retryCount: retryCount + 1 })));
                        }
                    } else if (item.type === 'request' && item.interactionId && item.action) {
                        const reqRes = await fetch(`${API_URL}/interactions/requests/${item.interactionId}/${item.action}`, {
                            method: 'POST',
                            headers
                        });
                        if (reqRes.status === 401 || reqRes.status === 403) {
                            await cache.delete(req);
                            break;
                        }
                        if (reqRes.ok) {
                            await cache.delete(req);
                            console.log(`${tag} Queued request synced for interaction:`, item.interactionId);
                        } else {
                            await cache.put(req, new Response(JSON.stringify({ ...item, retryCount: retryCount + 1 })));
                        }
                    }
                } catch (err) {
                    console.warn(`${tag} Action sync failed (will retry):`, err);
                }
            }
        } catch (e) {
            console.warn(`${tag} Error flushing offline actions:`, e);
        }
    }

    global.lpSwShared = {
        CHAT_SYNC_CHANNEL,
        getApiUrl,
        getCachedAuthToken,
        isHidePreviewEnabled,
        generateIdempotencyKey,
        isPartnerActiveInFocusedWindow,
        broadcastChatSync,
        showAutoClosingNotification,
        trackNotificationClick,
        openOrFocusChatOrUrl,
        queueOfflineAction,
        flushOfflineActions
    };
})(self);
