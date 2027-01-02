importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');
importScripts('/lp-sw-shared.js');

const {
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
} = self.lpSwShared;

const firebaseConfig = {
    apiKey: "AIzaSyBTEcc-NbugTTBb-mu9F2sQEajI1DG6NaU",
    projectId: "lifepartnerai-1d6f4",
    storageBucket: "lifepartnerai-1d6f4.firebasestorage.app",
    messagingSenderId: "909951442224",
    appId: "1:909951442224:web:65492d5367bdf8f2a1b9c0"
};

firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
    console.log('[firebase-messaging-sw.js] Received background message ', payload);

    // Crucial: If payload has a notification block, browser renders it natively (avoid duplicates).
    if (payload.notification) {
        return;
    }

    const origin = self.location.origin;
    const notificationTitle = payload.data?.title || 'Coming In Hot';
    const rawPhoto = payload.data?.senderPhoto || payload.data?.fromUserPhoto || null;
    const rawBanner = payload.data?.bannerUrl || null;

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
        icon: senderPhoto || `${origin}/icon.png`,
        badge: `${origin}/icon-192x192.png`,
        image: bannerUrl || senderPhoto || null,
        data: payload.data,
        vibrate: [200, 100, 200],
        silent: false,
        tag: payload.data?.connId || payload.data?.senderId || payload.data?.notificationId || payload.data?.from || 'lifepartner_alert',
        renotify: true
    };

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

    return self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clientList => {
        if (incomingSender && await isPartnerActiveInFocusedWindow(incomingSender, clientList)) {
            console.log('[firebase-messaging-sw.js] User actively viewing chat. Suppressing push.');
            return;
        }

        const hidePreview = await isHidePreviewEnabled();
        const isChat = payload.data?.type === 'message' || payload.data?.type === 'chat' || Boolean(incomingSender && payload.data?.type !== 'incoming_call' && payload.data?.type !== 'request' && payload.data?.type !== 'witty_reengagement');

        if (hidePreview && isChat) {
            const existing = await self.registration.getNotifications({ tag });
            const prevCount = (existing && existing[0]?.data?.hiddenCount) || 0;
            const nextCount = prevCount + 1;
            notificationOptions.image = null;
            notificationOptions.data = { ...notificationOptions.data, hiddenCount: nextCount };
            return self.registration.showNotification(notificationTitle, {
                ...notificationOptions,
                body: nextCount > 1 ? `${nextCount} new messages` : 'New message'
            });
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

self.addEventListener('notificationclick', function (event) {
    event.notification.close();

    const payloadData = event.notification.data || {};
    const interactionId = payloadData.interactionId;
    const notificationId = payloadData.notificationId;
    const action = event.action;
    const API_URL = getApiUrl();

    if (notificationId) {
        event.waitUntil(trackNotificationClick(notificationId, action));
    }

    if (action === 'find_matches') {
        event.waitUntil(openOrFocusChatOrUrl('/dashboard?tab=matches'));
        return;
    }

    if (action === 'love_guru') {
        event.waitUntil(openOrFocusChatOrUrl('/dashboard?tab=matches&openGuru=true'));
        return;
    }

    if (action === 'accept_request' || action === 'decline_request') {
        const actionType = action === 'accept_request' ? 'accept' : 'decline';

        event.waitUntil(
            getCachedAuthToken()
                .then(token => {
                    if (!token) throw new Error('No auth token cached');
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
                .then(() => {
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
                    return queueOfflineAction('req', { type: 'request', interactionId, action: actionType, retryCount: 0, timestamp: Date.now() }).then(() => {
                        return self.registration.showNotification('Match Request Update', {
                            body: actionType === 'accept' ? 'Request accepted (will sync when online) ✅' : 'Request declined (will sync when online) ❌',
                            icon: '/icon.png',
                            silent: false
                        });
                    });
                })
        );
        return;
    }

    if (action === 'like_message') {
        const messageId = payloadData.messageId;
        const senderId = payloadData.senderId || payloadData.connId || payloadData.from || payloadData.fromUserId;
        const senderPhoto = payloadData.senderPhoto || payloadData.fromUserPhoto || '';
        if (!messageId) return;

        event.waitUntil((async () => {
            const token = await getCachedAuthToken();
            if (!token) return;
            try {
                const response = await fetch(`${API_URL}/messages/${messageId}/like`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    }
                });
                if (response.status === 401 || response.status === 403) return;
                if (!response.ok) throw new Error(`API request failed with status: ${response.status}`);

                await broadcastChatSync({
                    type: 'SW_LIKE_SENT',
                    connId: senderId || null,
                    messageId,
                    timestamp: Date.now()
                });

                await showAutoClosingNotification('LifePartner AI', {
                    body: 'Message liked! ❤️',
                    icon: senderPhoto || '/icon.png',
                    silent: true,
                    tag: `like_status_${messageId}`
                }, 1500);
            } catch (err) {
                console.error('Failed to like message from notification (offline), queueing:', err);
                await queueOfflineAction('like', { type: 'like', messageId, retryCount: 0, timestamp: Date.now() });
                await showAutoClosingNotification('LifePartner AI', {
                    body: 'Message liked! ❤️ (will sync when online)',
                    icon: '/icon.png',
                    silent: true,
                    tag: `like_queued_${messageId}`
                }, 2200);
            }
        })());
        return;
    }

    if (action === 'reply_to_message') {
        const replyText = event.reply;
        const senderId = payloadData.senderId || payloadData.connId || payloadData.from || payloadData.fromUserId;
        const senderName = payloadData.senderName || payloadData.fromUserName || '';
        const senderPhoto = payloadData.senderPhoto || payloadData.fromUserPhoto || '';

        if (!replyText || !replyText.trim()) {
            const urlToOpen = senderId ? `/dashboard?tab=connections&chatId=${senderId}&focusReply=1&name=${encodeURIComponent(senderName)}&photo=${encodeURIComponent(senderPhoto)}` : '/dashboard';
            event.waitUntil(openOrFocusChatOrUrl(urlToOpen, { partnerId: senderId, partnerName: senderName, partnerPhoto: senderPhoto, focusReply: true }));
            return;
        }

        if (!senderId) return;
        const cleanReply = replyText.trim();
        const idempotencyKey = generateIdempotencyKey('fcm');

        event.waitUntil((async () => {
            const token = await getCachedAuthToken();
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

                if (!response.ok) throw new Error(`API request failed with status: ${response.status}`);

                const result = await response.json().catch(() => null);
                await fetch(`${API_URL}/messages/${senderId}/read`, { method: 'POST', headers }).catch(() => {});

                const clientsList = await broadcastChatSync({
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
                    await showAutoClosingNotification(label, {
                        body: cleanReply,
                        icon: senderPhoto || '/icon.png',
                        silent: true,
                        tag: `reply_status_${senderId}`
                    }, 1800);
                }
            } catch (err) {
                console.error('Failed to send reply from notification (offline), queueing:', err);
                await queueOfflineAction('reply', { type: 'reply', connId: senderId, text: cleanReply, idempotencyKey, retryCount: 0, timestamp: Date.now() });
                await showAutoClosingNotification('LifePartner AI', {
                    body: `Reply queued: "${cleanReply}" (will send when online)`,
                    icon: '/icon.png',
                    silent: true,
                    tag: `reply_queued_${senderId}`
                }, 2500);
            }
        })());
        return;
    }

    const type = payloadData.type;
    if (action === 'chat_now' || action === 'open_chat' || type === 'connection_online' || type === 'match') {
        const fromUserId = payloadData.fromUserId || payloadData.senderId;
        const fromUserName = payloadData.fromUserName || payloadData.senderName || 'Member';
        const fromUserPhoto = payloadData.fromUserPhoto || payloadData.senderPhoto || '';
        const urlToOpen = fromUserId
            ? `/chat/${fromUserId}?name=${encodeURIComponent(fromUserName)}&photo=${encodeURIComponent(fromUserPhoto)}`
            : `/dashboard?tab=connections`;

        event.waitUntil(openOrFocusChatOrUrl(urlToOpen, {
            partnerId: fromUserId,
            partnerName: fromUserName,
            partnerPhoto: fromUserPhoto
        }));
        return;
    }

    if (action === 'decline_call') return;

    if (action === 'answer_call' || type === 'incoming_call') {
        const callerId = payloadData.callerId || payloadData.senderId || payloadData.from;
        const callerName = payloadData.callerName || payloadData.senderName || 'Partner';
        const callerPhoto = payloadData.callerPhoto || payloadData.senderPhoto || '';
        const callType = payloadData.callType || 'video';
        const urlToOpen = callerId
            ? `/chat/${callerId}?action=answer_call&callType=${callType}&callerId=${callerId}&callerName=${encodeURIComponent(callerName)}&callerPhoto=${encodeURIComponent(callerPhoto)}`
            : '/dashboard?tab=connections';

        event.waitUntil(openOrFocusChatOrUrl(urlToOpen, { partnerId: callerId, forceNavigate: true }));
        return;
    }

    let targetTab = 'matches';
    if (type === 'request') targetTab = 'requests';
    else if (type === 'match') targetTab = 'connections';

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

    event.waitUntil(openOrFocusChatOrUrl(urlToOpen, targetChatPartner ? {
        partnerId: targetChatPartner,
        partnerName: pName,
        partnerPhoto: pPhoto
    } : null));
});

self.addEventListener('sync', function (event) {
    if (event.tag === 'sync-offline-actions' || event.tag === 'offline-sync') {
        event.waitUntil(flushOfflineActions('[Firebase SW Sync]'));
    }
});

self.addEventListener('activate', function (event) {
    event.waitUntil(flushOfflineActions('[Firebase SW Sync]'));
});
