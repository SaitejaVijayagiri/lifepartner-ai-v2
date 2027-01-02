importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

const firebaseConfig = {
    apiKey: "AIzaSyBTEcc-NbugTTBb-mu9F2sQEajI1DG6NaU",
    projectId: "lifepartnerai-1d6f4",
    storageBucket: "lifepartnerai-1d6f4.firebasestorage.app",
    messagingSenderId: "909951442224",
    appId: "1:909951442224:web:65492d5367bdf8f2a1b9c0"
};

// Initialize Firebase app in the service worker.
firebase.initializeApp(firebaseConfig);

// Retrieve an instance of Firebase Messaging so that it can handle background messages.
const messaging = firebase.messaging();
const CHAT_SYNC_CHANNEL = 'lp_chat_sync';

function getFcmApiUrl() {
    const origin = self.location.origin;
    if (origin.includes('localhost') || origin.includes('127.0.0.1')) return 'http://localhost:4000';
    if (origin.includes('10.0.2.2')) return 'http://10.0.2.2:4000';
    return 'https://lifepartner-backend-295663053086.asia-south1.run.app';
}

async function getFcmCachedAuthToken() {
    try {
        const cache = await caches.open('auth-token');
        const res = await cache.match('/token');
        return res ? await res.text() : null;
    } catch (_) {
        return null;
    }
}

async function isFcmPartnerActiveInFocusedWindow(incomingSender, clientList) {
    if (!incomingSender) return false;
    const cleanIncoming = String(incomingSender).trim().toLowerCase();
    const matchedByUrl = clientList.some(client =>
        client.focused && (
            client.url.toLowerCase().includes(`/chat/${cleanIncoming}`) ||
            client.url.toLowerCase().includes(`chatid=${cleanIncoming}`)
        )
    );
    if (matchedByUrl) return true;
    if (!clientList.some(c => c.focused)) return false;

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

async function broadcastFcmChatSync(payload) {
    try {
        if (typeof BroadcastChannel !== 'undefined') {
            const channel = new BroadcastChannel(CHAT_SYNC_CHANNEL);
            channel.postMessage(payload);
            channel.close();
        }
    } catch (_) {}

    try {
        const clientList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clientList) {
            client.postMessage(payload);
        }
        return clientList;
    } catch (_) {
        return [];
    }
}

async function showFcmAutoClosingNotification(title, options, autoCloseMs = 1800) {
    await self.registration.showNotification(title, options);
    if (!options.tag || autoCloseMs <= 0) return;
    await new Promise(resolve => setTimeout(resolve, autoCloseMs));
    try {
        const shown = await self.registration.getNotifications({ tag: options.tag });
        shown.forEach(n => n.close());
    } catch (_) {}
}

function generateFcmIdempotencyKey() {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
    } catch (_) {}
    return `fcm_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

async function openOrFocusFcmUrl(targetUrl, meta) {
    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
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

    const origin = self.location.origin;
    for (const client of windowClients) {
        if (client.url && client.url.startsWith(origin)) {
            if ('navigate' in client) await client.navigate(targetUrl);
            if ('focus' in client) return client.focus();
        }
    }

    if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
    }
}

messaging.onBackgroundMessage((payload) => {
    console.log('[firebase-messaging-sw.js] Received background message ', payload);
    
    // Crucial: If the payload contains a notification block, the browser natively handles displaying it.
    // Calling self.registration.showNotification here would create duplicate/double notifications!
    if (payload.notification) {
        console.log('[firebase-messaging-sw.js] Native notification block present. Bypassing manual showNotification to avoid duplicates.');
        return;
    }
    
    const origin = self.location.origin;
    const notificationTitle = payload.data?.title || 'Coming In Hot';
    const rawPhoto = payload.data?.senderPhoto || payload.data?.fromUserPhoto || null;
    const rawBanner = payload.data?.bannerUrl || null;
    
    // Resolve relative path to absolute URL if needed to guarantee display on all browsers/platforms
    let senderPhoto = rawPhoto;
    if (senderPhoto && !senderPhoto.startsWith('http') && !senderPhoto.startsWith('data:')) {
        const cleanPath = senderPhoto.startsWith('/') ? senderPhoto.slice(1) : senderPhoto;
        senderPhoto = `${origin}/${cleanPath}`;
    }

    let bannerUrl = rawBanner;
    if (bannerUrl && !bannerUrl.startsWith('http') && !bannerUrl.startsWith('data:')) {
        const cleanPath = bannerUrl.startsWith('/') ? bannerUrl.slice(1) : bannerUrl;
        bannerUrl = `${origin}/${cleanPath}`;
    }
    
    const notificationOptions = {
        body: payload.data?.body || 'New Notification',
        icon: senderPhoto || `${origin}/icon.png`, // Absolute path to sender avatar or platform logo
        badge: `${origin}/icon-192x192.png`, // Absolute path to app logo badge
        image: bannerUrl || senderPhoto || null, // Optional large image preview (useful for story updates)
        data: payload.data,
        vibrate: [200, 100, 200], // Haptic vibration pattern for Android/mobile devices
        silent: false, // Explicitly tell browser/device to play default system alert sound
        tag: payload.data?.connId || payload.data?.senderId || payload.data?.notificationId || payload.data?.from || 'lifepartner_alert',
        renotify: true
    };

    // Add Accept/Decline actions if it's an interest request!
    if (payload.data?.type === 'request') {
        notificationOptions.actions = [
            { action: 'accept_request', title: 'Connect 💖' },
            { action: 'decline_request', title: 'Not Now' }
        ];
    } else if (payload.data?.type === 'incoming_call') {
        notificationOptions.actions = [
            { action: 'answer_call', title: 'Answer 📞' },
            { action: 'decline_call', title: 'Decline ❌' }
        ];
        notificationOptions.requireInteraction = true;
        notificationOptions.vibrate = [500, 200, 500, 200, 500];
    } else if (payload.data?.type === 'match') {
        notificationOptions.actions = [
            { action: 'open_chat', title: 'Chat Now 💬' }
        ];
    } else if (payload.data?.type === 'chat' || payload.data?.type === 'message' || payload.data?.senderId || payload.data?.connId || payload.data?.from) {
        // WhatsApp-style inline quick reply and like actions for all chat messages
        const actions = [];
        if (payload.data?.messageId) {
            actions.push({ action: 'like_message', title: 'Like ❤️' });
        }
        actions.push({ action: 'reply_to_message', title: 'Reply 💬' });
        notificationOptions.actions = actions;
    } else if (payload.data?.type === 'witty_reengagement') {
        notificationOptions.actions = [
            { action: 'find_matches', title: 'Swipe Matches 🔍' },
            { action: 'love_guru', title: 'Ask Love Guru 🤖' }
        ];
    }

    const incomingSender = payload.data?.connId || payload.data?.senderId || payload.data?.from;
    const tag = incomingSender ? `chat_${String(incomingSender).toLowerCase()}` : (payload.data?.notificationId || 'lifepartner_alert');
    notificationOptions.tag = tag;

    if (payload.data?.actions && typeof payload.data.actions === 'string') {
        try {
            const parsedActions = JSON.parse(payload.data.actions);
            if (Array.isArray(parsedActions) && parsedActions.length > 0) {
                notificationOptions.actions = parsedActions;
            }
        } catch (_) {}
    }

    // Suppress push when actively viewing this partner chat, otherwise stack up to 4 lines
    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clientList => {
        if (incomingSender && await isFcmPartnerActiveInFocusedWindow(incomingSender, clientList)) {
            console.log('[firebase-messaging-sw.js] User actively viewing chat. Suppressing push.');
            return;
        }

        const existingNotifications = await self.registration.getNotifications({ tag });
        let finalTitle = notificationTitle;
        let finalBody = notificationOptions.body;
        if (existingNotifications && existingNotifications.length > 0 && incomingSender) {
            const existing = existingNotifications[0];
            const existingList = (existing.data && existing.data.stacked) || [existing.body];
            const updatedList = [...existingList, notificationOptions.body].slice(-4);
            finalTitle = `${notificationTitle} (${updatedList.length} messages)`;
            finalBody = updatedList.join('\n');
            notificationOptions.data = { ...notificationOptions.data, stacked: updatedList };
        }
        return self.registration.showNotification(finalTitle, { ...notificationOptions, body: finalBody });
    });
});

// Handle clicks natively for offline notifications
self.addEventListener('notificationclick', function(event) {
    console.log('[firebase-messaging-sw.js] Notification click received.');

    event.notification.close();

    const payloadData = event.notification.data || {};
    const interactionId = payloadData.interactionId;
    const notificationId = payloadData.notificationId;
    const action = event.action;

    // Record the push click in database log asynchronously
    if (notificationId) {
        const API_URL = getFcmApiUrl();
            
        event.waitUntil(
            fetch(`${API_URL}/notifications/${notificationId}/click`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ action: action || 'notification_body' })
            })
            .then(res => res.json())
            .then(data => console.log('Successfully recorded push click in DB:', data))
            .catch(err => console.error('Failed to track push click:', err))
        );
    }

    // Check if an action button was clicked
    if (action === 'find_matches') {
        const urlToOpen = '/dashboard?tab=matches';
        event.waitUntil(
            clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
                for (let i = 0; i < windowClients.length; i++) {
                    const client = windowClients[i];
                    if (client.url.includes('/dashboard')) {
                        if ('navigate' in client) client.navigate(urlToOpen);
                        if ('focus' in client) return client.focus();
                    }
                }
                if (clients.openWindow) return clients.openWindow(urlToOpen);
            })
        );
        return;
    }

    if (action === 'love_guru') {
        const urlToOpen = '/dashboard?tab=matches&openGuru=true';
        event.waitUntil(
            clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
                for (let i = 0; i < windowClients.length; i++) {
                    const client = windowClients[i];
                    if (client.url.includes('/dashboard')) {
                        if ('navigate' in client) client.navigate(urlToOpen);
                        if ('focus' in client) return client.focus();
                    }
                }
                if (clients.openWindow) return clients.openWindow(urlToOpen);
            })
        );
        return;
    }

    if (action === 'accept_request' || action === 'decline_request') {
        const actionType = action === 'accept_request' ? 'accept' : 'decline';
        const API_URL = getFcmApiUrl();

        event.waitUntil(
            caches.open('auth-token')
                .then(cache => cache.match('/token'))
                .then(res => {
                    if (!res) throw new Error('No auth token cached');
                    return res.text();
                })
                .then(token => {
                    return fetch(`${API_URL}/interactions/requests/${interactionId}/${actionType}`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        }
                    });
                })
                .then(response => {
                    if (!response.ok) throw new Error(`API request failed with status: ${response.status}`);
                    return response.json();
                })
                .then(result => {
                    console.log(`Successfully completed interest action: ${actionType}`, result);
                    const msgText = actionType === 'accept' 
                        ? 'You accepted the interest request! 🎉' 
                        : 'You declined the interest request.';
                        
                    return self.registration.showNotification('Match Request Update', {
                        body: msgText,
                        icon: '/icon.png',
                        silent: false
                    });
                })
                .catch(err => {
                    console.error('Failed to perform background notification action (offline), queueing:', err);
                    caches.open('offline-actions').then(cache => {
                        const item = { type: 'request', interactionId, action: actionType, timestamp: Date.now() };
                        return cache.put('/req_' + Date.now(), new Response(JSON.stringify(item)));
                    }).catch(console.error);

                    return self.registration.showNotification('Match Request Update', {
                        body: actionType === 'accept' ? 'Request accepted (will sync when online) ✅' : 'Request declined (will sync when online) ❌',
                        icon: '/icon.png',
                        silent: false
                    });
                })
        );
        return;
    }

    // Like message action click handler
    if (action === 'like_message') {
        const messageId = payloadData.messageId;
        const senderId = payloadData.senderId || payloadData.connId || payloadData.from || payloadData.fromUserId;
        const senderPhoto = payloadData.senderPhoto || payloadData.fromUserPhoto || '';
        if (!messageId) return;

        const API_URL = getFcmApiUrl();

        event.waitUntil((async () => {
            const token = await getFcmCachedAuthToken();
            if (!token) return;
            try {
                const headers = {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                };
                const response = await fetch(`${API_URL}/messages/${messageId}/like`, { method: 'POST', headers });
                if (response.status === 401 || response.status === 403) return;
                if (!response.ok) throw new Error(`API request failed with status: ${response.status}`);

                await broadcastFcmChatSync({
                    type: 'SW_LIKE_SENT',
                    connId: senderId || null,
                    messageId,
                    timestamp: Date.now()
                });

                await showFcmAutoClosingNotification('LifePartner AI', {
                    body: 'Message liked! ❤️',
                    icon: senderPhoto || '/icon.png',
                    silent: true,
                    tag: `like_status_${messageId}`
                }, 1500);
            } catch (err) {
                console.error('Failed to like message from notification (offline), queueing:', err);
                const cache = await caches.open('offline-actions');
                await cache.put('/like_' + Date.now(), new Response(JSON.stringify({ type: 'like', messageId, timestamp: Date.now() })));
                await showFcmAutoClosingNotification('LifePartner AI', {
                    body: 'Message liked! ❤️ (will sync when online)',
                    icon: '/icon.png',
                    silent: true,
                    tag: `like_queued_${messageId}`
                }, 2200);
            }
        })());
        return;
    }

    // Inline reply action click handler
    if (action === 'reply_to_message') {
        const replyText = event.reply;
        const senderId = payloadData.senderId || payloadData.connId || payloadData.from || payloadData.fromUserId;
        const senderName = payloadData.senderName || payloadData.fromUserName || '';
        const senderPhoto = payloadData.senderPhoto || payloadData.fromUserPhoto || '';

        if (!replyText || !replyText.trim()) {
            const urlToOpen = senderId ? `/dashboard?tab=connections&chatId=${senderId}&focusReply=1&name=${encodeURIComponent(senderName)}&photo=${encodeURIComponent(senderPhoto)}` : '/dashboard';
            event.waitUntil(openOrFocusFcmUrl(urlToOpen, { partnerId: senderId, partnerName: senderName, partnerPhoto: senderPhoto, focusReply: true }));
            return;
        }

        if (!senderId) return;
        const cleanReply = replyText.trim();
        const API_URL = getFcmApiUrl();
        const idempotencyKey = generateFcmIdempotencyKey();

        event.waitUntil((async () => {
            const token = await getFcmCachedAuthToken();
            if (!token) {
                await self.registration.showNotification('Sign in required', {
                    body: 'Tap to sign in and send your reply',
                    icon: '/icon.png',
                    tag: 'reply_auth_error',
                    data: { url: '/login' }
                });
                return;
            }

            try {
                const headers = {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                    'Idempotency-Key': idempotencyKey
                };
                const response = await fetch(`${API_URL}/messages/${senderId}/send`, {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({ text: cleanReply, clientMessageId: idempotencyKey })
                });

                if (response.status === 401 || response.status === 403) {
                    await self.registration.showNotification('Session expired', {
                        body: 'Please sign in again to send messages',
                        icon: '/icon.png',
                        tag: 'reply_auth_error',
                        data: { url: '/login' }
                    });
                    return;
                }

                if (!response.ok) {
                    throw new Error(`API request failed with status: ${response.status}`);
                }

                const result = await response.json().catch(() => null);
                await fetch(`${API_URL}/messages/${senderId}/read`, { method: 'POST', headers }).catch(() => {});

                const clientsList = await broadcastFcmChatSync({
                    type: 'SW_REPLY_SENT',
                    connId: senderId,
                    partnerId: senderId,
                    text: cleanReply,
                    message: result?.message || null,
                    timestamp: Date.now()
                });

                const hasVisibleTab = clientsList.some(c => c.visibilityState === 'visible');
                if (!hasVisibleTab) {
                    const label = senderName ? `Replied to ${senderName}` : 'Reply delivered';
                    await showFcmAutoClosingNotification(label, {
                        body: cleanReply,
                        icon: senderPhoto || '/icon.png',
                        silent: true,
                        tag: `reply_status_${senderId}`
                    }, 1800);
                }
            } catch (err) {
                console.error('Failed to send reply from notification (offline), queueing:', err);
                const cache = await caches.open('offline-actions');
                await cache.put('/reply_' + Date.now(), new Response(JSON.stringify({ type: 'reply', connId: senderId, text: cleanReply, idempotencyKey, retryCount: 0, timestamp: Date.now() })));
                await showFcmAutoClosingNotification('LifePartner AI', {
                    body: `Reply queued: "${cleanReply}" (will send when online)`,
                    icon: '/icon.png',
                    silent: true,
                    tag: `reply_queued_${senderId}`
                }, 2500);
            }
        })());
        return;
    }

    // Connection online action or body click handler
    const type = payloadData.type;
    if (action === 'chat_now' || action === 'open_chat' || type === 'connection_online' || type === 'match') {
        const fromUserId = payloadData.fromUserId || payloadData.senderId;
        const fromUserName = payloadData.fromUserName || payloadData.senderName || 'Member';
        const fromUserPhoto = payloadData.fromUserPhoto || payloadData.senderPhoto || '';

        let urlToOpen = `/dashboard?tab=connections`;
        if (fromUserId) {
            urlToOpen = `/chat/${fromUserId}?name=${encodeURIComponent(fromUserName)}&photo=${encodeURIComponent(fromUserPhoto)}`;
        }

        event.waitUntil(openOrFocusFcmUrl(urlToOpen, {
            partnerId: fromUserId,
            partnerName: fromUserName,
            partnerPhoto: fromUserPhoto
        }));
        return;
    }

    if (action === 'decline_call') {
        return; // Notification already closed
    }

    if (action === 'answer_call' || type === 'incoming_call') {
        const callerId = payloadData.callerId || payloadData.senderId || payloadData.from;
        const callerName = payloadData.callerName || payloadData.senderName || 'Partner';
        const callerPhoto = payloadData.callerPhoto || payloadData.senderPhoto || '';
        const callType = payloadData.callType || 'video';
        const urlToOpen = callerId
            ? `/chat/${callerId}?action=answer_call&callType=${callType}&callerId=${callerId}&callerName=${encodeURIComponent(callerName)}&callerPhoto=${encodeURIComponent(callerPhoto)}`
            : '/dashboard?tab=connections';

        event.waitUntil(
            clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
                for (let i = 0; i < windowClients.length; i++) {
                    const client = windowClients[i];
                    if (client.url.includes('/chat/') || client.url.includes('/dashboard')) {
                        if ('navigate' in client) client.navigate(urlToOpen);
                        if ('focus' in client) return client.focus();
                    }
                }
                if (clients.openWindow) return clients.openWindow(urlToOpen);
            })
        );
        return;
    }

    // Determine target tab from payload data
    let targetTab = 'matches';
    if (type === 'request') {
        targetTab = 'requests';
    } else if (type === 'match') {
        targetTab = 'connections';
    }
    
    let urlToOpen = payloadData.url || `/dashboard?tab=${targetTab}`;
    if (!payloadData.url && (type === 'match' || type === 'message' || type === 'chat' || payloadData.senderId || payloadData.chatId)) {
        const id = payloadData.senderId || payloadData.chatId;
        const pName = payloadData.senderName || payloadData.callerName || '';
        const pPhoto = payloadData.senderPhoto || payloadData.callerPhoto || '';
        urlToOpen = `/chat/${id}?partnerName=${encodeURIComponent(pName)}&partnerPhoto=${encodeURIComponent(pPhoto)}&name=${encodeURIComponent(pName)}&photo=${encodeURIComponent(pPhoto)}`;
    } else if (!payloadData.url && (type === 'like' || type === 'view') && (payloadData.fromUserId || payloadData.from || payloadData.senderId)) {
        const id = payloadData.fromUserId || payloadData.from || payloadData.senderId;
        urlToOpen = `/dashboard?tab=matches&viewProfile=${id}`;
    } else if (!payloadData.url && type === 'request' && (payloadData.fromUserId || payloadData.from || payloadData.senderId)) {
        const id = payloadData.fromUserId || payloadData.from || payloadData.senderId;
        urlToOpen = `/dashboard?tab=requests&viewProfile=${id}`;
    }

    const targetChatPartner = payloadData.senderId || payloadData.connId || payloadData.chatId || payloadData.from || payloadData.fromUserId;
    const pName = payloadData.senderName || payloadData.fromUserName || payloadData.callerName || '';
    const pPhoto = payloadData.senderPhoto || payloadData.fromUserPhoto || payloadData.callerPhoto || '';

    event.waitUntil(openOrFocusFcmUrl(urlToOpen, targetChatPartner ? {
        partnerId: targetChatPartner,
        partnerName: pName,
        partnerPhoto: pPhoto
    } : null));
});

// Offline Queue Synchronization (Background Sync & Active Wakeup)
async function flushOfflineActions() {
    try {
        if (!('caches' in self)) return;
        const cache = await caches.open('offline-actions');
        const keys = await cache.keys();
        if (!keys || keys.length === 0) return;

        const token = await getFcmCachedAuthToken();
        if (!token) return;
        const headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        };

        const API_URL = getFcmApiUrl();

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
                    const idempotencyKey = item.idempotencyKey || generateFcmIdempotencyKey();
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
                        await broadcastFcmChatSync({
                            type: 'SW_REPLY_SENT',
                            connId: item.connId,
                            partnerId: item.connId,
                            text: item.text,
                            message: result?.message || null,
                            timestamp: Date.now()
                        });
                        console.log('[Firebase SW Sync] Queued reply delivered to:', item.connId);
                    } else {
                        await cache.put(req, new Response(JSON.stringify({ ...item, idempotencyKey, retryCount: retryCount + 1 })));
                    }
                } else if (item.type === 'like' && item.messageId) {
                    const likeRes = await fetch(`${API_URL}/messages/${item.messageId}/like`, {
                        method: 'POST',
                        headers
                    });
                    if (likeRes.status === 401 || likeRes.status === 403) break;
                    if (likeRes.ok) {
                        await cache.delete(req);
                        console.log('[Firebase SW Sync] Queued like synced for message:', item.messageId);
                    }
                } else if (item.type === 'request' && item.interactionId && item.action) {
                    const reqRes = await fetch(`${API_URL}/interactions/requests/${item.interactionId}/${item.action}`, {
                        method: 'POST',
                        headers
                    });
                    if (reqRes.status === 401 || reqRes.status === 403) break;
                    if (reqRes.ok) {
                        await cache.delete(req);
                        console.log('[Firebase SW Sync] Queued request synced for interaction:', item.interactionId);
                    }
                }
            } catch (err) {
                console.warn('[Firebase SW Sync] Action sync failed (will retry):', err);
            }
        }
    } catch (e) {
        console.warn('[Firebase SW Sync] Error flushing offline actions:', e);
    }
}

self.addEventListener('sync', function(event) {
    if (event.tag === 'sync-offline-actions' || event.tag === 'offline-sync') {
        event.waitUntil(flushOfflineActions());
    }
});

self.addEventListener('activate', function(event) {
    event.waitUntil(flushOfflineActions());
});

