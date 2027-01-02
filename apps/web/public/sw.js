// LifePartner AI Service Worker (W3C Web Push & Notification Actions)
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

self.addEventListener('push', function (event) {
    if (!event.data) return;

    try {
        const payload = event.data.json();
        if (payload.ping || payload.silent) {
            return;
        }
        const origin = self.location.origin;
        const title = payload.title || payload.data?.title || 'LifePartner AI';
        const rawPhoto = payload.icon || payload.data?.senderPhoto || payload.data?.fromUserPhoto || null;
        const rawBanner = payload.image || payload.data?.bannerUrl || null;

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

        const data = payload.data || payload;
        const rawBody = payload.body || data.body || 'You have a new update';

        const options = {
            body: rawBody,
            icon: senderPhoto || `${origin}/icon.png`,
            badge: `${origin}/icon-192x192.png`,
            image: bannerUrl || null,
            data: data,
            vibrate: [200, 100, 200],
            tag: data.connId || data.senderId || data.notificationId || 'lifepartner_alert',
            renotify: true
        };

        if (data.type === 'request') {
            options.actions = [
                { action: 'accept_request', title: 'Connect 💖' },
                { action: 'decline_request', title: 'Not Now' }
            ];
        } else if (data.type === 'incoming_call') {
            options.actions = [
                { action: 'answer_call', title: 'Answer 📞' },
                { action: 'decline_call', title: 'Decline ❌' }
            ];
            options.requireInteraction = true;
            options.vibrate = [500, 200, 500, 200, 500];
        } else if (data.type === 'match') {
            options.actions = [
                { action: 'open_chat', title: 'Chat Now 💬' }
            ];
        } else if (data.type === 'message' || data.type === 'chat' || data.senderId || data.connId || data.from || data.fromUserId) {
            const actions = [];
            if (data.messageId) {
                actions.push({ action: 'like_message', title: 'Like ❤️' });
            }
            actions.push({ action: 'reply_to_message', title: 'Reply 💬' });
            options.actions = actions;
        } else if (data.type === 'witty_reengagement') {
            options.actions = [
                { action: 'find_matches', title: 'Swipe Matches 🔍' },
                { action: 'love_guru', title: 'Ask Love Guru 🤖' }
            ];
        }

        const pushPromise = self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async clientList => {
            const incomingSender = data.senderId || data.connId || data.from || data.fromUserId;

            if (incomingSender && await isPartnerActiveInFocusedWindow(incomingSender, clientList)) {
                console.log('[SW] User is actively chatting with this sender in focused window. Suppressing push notification.');
                return;
            }

            const hidePreview = await isHidePreviewEnabled();
            const isChat = data.type === 'message' || data.type === 'chat' || Boolean(incomingSender && data.type !== 'incoming_call' && data.type !== 'request' && data.type !== 'witty_reengagement');

            const tag = incomingSender ? `chat_${String(incomingSender).toLowerCase()}` : (data.notificationId || 'lifepartner_alert');
            options.tag = tag;

            if (hidePreview && isChat) {
                const existing = await self.registration.getNotifications({ tag });
                const prevCount = (existing && existing[0]?.data?.hiddenCount) || 0;
                const nextCount = prevCount + 1;
                options.image = null;
                options.data = { ...options.data, hiddenCount: nextCount };
                return self.registration.showNotification(title, {
                    ...options,
                    body: nextCount > 1 ? `${nextCount} new messages` : 'New message'
                });
            }

            // WhatsApp-style notification stacking for chat messages
            const existingNotifications = await self.registration.getNotifications({ tag });
            let finalTitle = title;
            let finalBody = options.body;
            if (existingNotifications && existingNotifications.length > 0 && incomingSender) {
                const existing = existingNotifications[0];
                const existingList = (existing.data && existing.data.stacked) || [existing.body];
                const updatedList = [...existingList, options.body].slice(-4);
                finalTitle = `${title} (${updatedList.length} messages)`;
                finalBody = updatedList.join('\n');
                options.data = { ...options.data, stacked: updatedList };
            }
            return self.registration.showNotification(finalTitle, { ...options, body: finalBody });
        });

        event.waitUntil(pushPromise);
    } catch (err) {
        console.error('Error handling push event:', err);
    }
});

self.addEventListener('notificationclick', function (event) {
    event.notification.close();

    const payloadData = event.notification.data || {};
    const action = event.action;
    const senderId = payloadData.senderId || payloadData.connId || payloadData.from || payloadData.fromUserId;
    const senderName = payloadData.senderName || payloadData.callerName || '';
    const senderPhoto = payloadData.senderPhoto || payloadData.callerPhoto || '';
    const messageId = payloadData.messageId;
    const interactionId = payloadData.interactionId;
    const API_URL = getApiUrl();

    if (payloadData.notificationId) {
        event.waitUntil(trackNotificationClick(payloadData.notificationId, action));
    }

    // 1. Reply action (handles native event.reply if ever supported, otherwise focuses chat composer directly)
    if (action === 'reply_to_message') {
        const replyText = event.reply;
        if (!replyText || !replyText.trim()) {
            const targetUrl = senderId ? `/dashboard?tab=connections&chatId=${senderId}&focusReply=1&name=${encodeURIComponent(senderName)}&photo=${encodeURIComponent(senderPhoto)}` : '/dashboard';
            event.waitUntil(openOrFocusChatOrUrl(targetUrl, { partnerId: senderId, partnerName: senderName, partnerPhoto: senderPhoto, focusReply: true }));
            return;
        }

        if (!senderId) return;
        const cleanReply = replyText.trim();
        const idempotencyKey = generateIdempotencyKey('sw');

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

                if (!response.ok) {
                    throw new Error(`Failed to send reply HTTP status: ${response.status}`);
                }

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
                console.error('Failed to send reply from SW (offline), queueing:', err);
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

    // 2. Like message action
    if (action === 'like_message') {
        if (!messageId) return;

        event.waitUntil((async () => {
            const token = await getCachedAuthToken();
            if (!token) {
                await self.registration.showNotification('Sign in required', {
                    body: 'Tap to sign in and react to messages',
                    icon: '/icon.png',
                    tag: 'reply_auth_error',
                    data: { url: '/login' }
                });
                return;
            }

            try {
                const headers = {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                };
                const response = await fetch(`${API_URL}/messages/${messageId}/like`, {
                    method: 'POST',
                    headers
                });

                if (response.status === 401 || response.status === 403) return;
                if (!response.ok) throw new Error(`Failed to like message HTTP status: ${response.status}`);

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
                console.error('Failed to like message from SW (offline), queueing:', err);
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

    // 3. Accept / Decline request action
    if (action === 'accept_request' || action === 'decline_request') {
        const actionType = action === 'accept_request' ? 'accept' : 'decline';
        if (!interactionId) return;

        event.waitUntil(
            getCachedAuthToken()
                .then(token => {
                    const headers = { 'Content-Type': 'application/json' };
                    if (token) headers['Authorization'] = `Bearer ${token}`;

                    return fetch(`${API_URL}/interactions/requests/${interactionId}/${actionType}`, {
                        method: 'POST',
                        headers
                    });
                })
                .then(() => {
                    return self.registration.showNotification('Match Request Update', {
                        body: actionType === 'accept' ? 'You accepted the interest request! 🎉' : 'You declined the request.',
                        icon: '/icon.png'
                    });
                })
                .catch(err => {
                    console.error('Failed to process request action (offline), queueing:', err);
                    return queueOfflineAction('req', { type: 'request', interactionId, action: actionType, retryCount: 0, timestamp: Date.now() }).then(() => {
                        return self.registration.showNotification('Match Request Update', {
                            body: actionType === 'accept' ? 'Request accepted (will sync when online) ✅' : 'Request declined (will sync when online) ❌',
                            icon: '/icon.png'
                        });
                    });
                })
        );
        return;
    }

    // 3.5. Decline call action
    if (action === 'decline_call') return;

    // 3.6. Answer call action or incoming call tap
    if (action === 'answer_call' || (payloadData.type === 'incoming_call' && !action)) {
        const callerId = payloadData.callerId || payloadData.senderId || payloadData.from;
        const callerName = payloadData.callerName || payloadData.senderName || 'Partner';
        const callerPhoto = payloadData.callerPhoto || payloadData.senderPhoto || '';
        const callType = payloadData.callType || 'video';

        const targetUrl = callerId
            ? `/chat/${callerId}?action=answer_call&callType=${callType}&callerName=${encodeURIComponent(callerName)}&callerPhoto=${encodeURIComponent(callerPhoto)}`
            : '/dashboard?tab=connections';

        event.waitUntil(openOrFocusChatOrUrl(targetUrl, { partnerId: callerId, forceNavigate: true }));
        return;
    }

    // 3.7. Match connection tap or Chat Now button
    if (action === 'open_chat' || (payloadData.type === 'match' && !action)) {
        const targetPartnerId = payloadData.senderId || payloadData.connId || payloadData.fromUserId || payloadData.from;
        const targetUrl = payloadData.url || (targetPartnerId ? `/chat/${targetPartnerId}` : '/dashboard?tab=connections');

        event.waitUntil(openOrFocusChatOrUrl(targetUrl, {
            partnerId: targetPartnerId,
            partnerName: senderName,
            partnerPhoto: senderPhoto
        }));
        return;
    }

    // 4. Default click: Open / focus target app window
    let targetUrl = payloadData.url || '/dashboard';
    if (!payloadData.url && senderId) {
        targetUrl = `/chat/${senderId}?partnerName=${encodeURIComponent(senderName)}&partnerPhoto=${encodeURIComponent(senderPhoto)}&name=${encodeURIComponent(senderName)}&photo=${encodeURIComponent(senderPhoto)}`;
    } else if (!payloadData.url && (payloadData.type === 'like' || payloadData.type === 'view') && (payloadData.fromUserId || payloadData.from)) {
        const id = payloadData.fromUserId || payloadData.from;
        targetUrl = `/dashboard?tab=matches&viewProfile=${id}`;
    } else if (!payloadData.url && payloadData.type === 'request' && (payloadData.fromUserId || payloadData.from)) {
        const id = payloadData.fromUserId || payloadData.from;
        targetUrl = `/dashboard?tab=requests&viewProfile=${id}`;
    }

    event.waitUntil(openOrFocusChatOrUrl(targetUrl, senderId ? {
        partnerId: senderId,
        partnerName: senderName,
        partnerPhoto: senderPhoto
    } : null));
});

self.addEventListener('sync', function (event) {
    if (event.tag === 'sync-offline-actions' || event.tag === 'offline-sync') {
        event.waitUntil(flushOfflineActions('[SW Sync]'));
    }
});

self.addEventListener('activate', function (event) {
    event.waitUntil(flushOfflineActions('[SW Sync]'));
});
