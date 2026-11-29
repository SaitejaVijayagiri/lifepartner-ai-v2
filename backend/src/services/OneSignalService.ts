import axios from 'axios';

export class OneSignalService {
    private static instance: OneSignalService;
    private appId: string = '';
    private apiKey: string = '';
    private initialized = false;

    private constructor() {
        this.appId = process.env.ONESIGNAL_APP_ID || '';
        this.apiKey = process.env.ONESIGNAL_REST_API_KEY || '';

        if (this.appId && this.apiKey) {
            this.initialized = true;
            console.log('OneSignal Service Initialized ✓');
        } else {
            console.log('OneSignal: ONESIGNAL_APP_ID or ONESIGNAL_REST_API_KEY not provided.');
        }
    }

    public static getInstance(): OneSignalService {
        if (!OneSignalService.instance) {
            OneSignalService.instance = new OneSignalService();
        }
        return OneSignalService.instance;
    }

    public isReady(): boolean {
        return this.initialized;
    }

    public getAppId(): string {
        return this.appId;
    }

    public async sendToUser(userId: string, title: string, body: string, data?: any): Promise<boolean> {
        if (!this.initialized) {
            return false;
        }

        let payload: any = null;
        try {
            const senderPhoto = data?.fromUserPhoto || data?.senderPhoto || data?.avatarUrl || data?.callerPhoto || null;
            let bannerUrl = data?.bannerUrl || null;
            if (bannerUrl && bannerUrl.startsWith('/')) {
                const frontendUrl = process.env.FRONTEND_URL || 'https://www.lifepartnerai.in';
                const cleanBase = frontendUrl.endsWith('/') ? frontendUrl.slice(0, -1) : frontendUrl;
                bannerUrl = `${cleanBase}${bannerUrl}`;
            }

            const rawUrl = data?.url || 
                (data?.callerId ? `/chat/${data.callerId}?action=answer_call&callType=${data?.callType || 'video'}` : 
                (data?.senderId ? `/chat/${data.senderId}` : '/dashboard'));
            const frontendUrl = process.env.FRONTEND_URL || 'https://www.lifepartnerai.in';
            const cleanBase = frontendUrl.endsWith('/') ? frontendUrl.slice(0, -1) : frontendUrl;
            const targetUrl = rawUrl.startsWith('http') ? rawUrl : `${cleanBase}${rawUrl.startsWith('/') ? rawUrl : '/' + rawUrl}`;

            const buttons: any[] = [];
            // If incoming call, offer Answer & Decline buttons
            if (data?.type === 'incoming_call') {
                buttons.push(
                    { id: 'answer', text: 'Answer 📞' },
                    { id: 'decline', text: 'Decline ❌' }
                );
            } else if (data?.type === 'request') {
                buttons.push(
                    { id: 'accept', text: 'Connect 💖' },
                    { id: 'decline', text: 'Not Now' }
                );
            } else if (data?.type === 'match') {
                buttons.push(
                    { id: 'chat_now', text: 'Chat Now 💬' }
                );
            } else if (data?.type === 'message' || data?.type === 'chat' || data?.senderId || data?.connId) {
                // If chat message, offer quick reply and like
                buttons.push(
                    { id: 'reply', text: 'Reply 💬', icon: 'ic_menu_send' },
                    { id: 'like', text: '❤️ Like' }
                );
            } else if (data?.type === 'witty_reengagement') {
                buttons.push(
                    { id: 'matches', text: 'Swipe Matches 🔍' },
                    { id: 'guru', text: 'Ask Love Guru 🤖' }
                );
            }

            let subIds: string[] = [];
            try {
                const { prisma } = require('../prisma');
                const onesignalTokens = await prisma.device_tokens.findMany({
                    where: {
                        user_id: userId,
                        platform: 'onesignal'
                    },
                    select: { token: true }
                });
                subIds = onesignalTokens
                    .map((t: any) => t.token)
                    .filter((t: string) => t && t.length > 20 && !t.startsWith('{'));
            } catch (_) {}

            let relativePath = rawUrl;
            if (rawUrl.startsWith('http')) {
                try {
                    const parsed = new URL(rawUrl);
                    relativePath = parsed.pathname + parsed.search;
                } catch (_) {
                    relativePath = '/dashboard';
                }
            }
            if (!relativePath.startsWith('/')) {
                relativePath = '/' + relativePath;
            }

            payload = {
                app_id: this.appId,
                include_aliases: {
                    external_id: [userId]
                },
                target_channel: 'push',
                headings: { en: title },
                contents: { en: body },
                data: {
                    ...data,
                    route: relativePath,
                    targetPath: relativePath,
                    url: targetUrl,
                    senderId: data?.senderId || data?.connId || (data?.callerId || null)
                },
                web_url: targetUrl,
                app_url: `lifepartner://${relativePath.slice(1)}`,
                priority: 10,
                android_visibility: 1,
                android_accent_color: 'FFFF4081',
                small_icon: 'ic_stat_notification',
                android_group: data?.senderId ? `chat_${data.senderId}` : 'com.lifepartner.ai.CHATS',
                android_group_message: { en: '$[notif_count] new messages' },
                collapse_id: data?.senderId ? `chat_${data.senderId}` : undefined
            };

            if (subIds.length > 0) {
                payload.include_subscription_ids = subIds;
            }

            const defaultAppLogo = 'https://www.lifepartnerai.in/icon-512x512.png';
            const iconUrl = senderPhoto || defaultAppLogo;
            payload.large_icon = iconUrl;
            payload.chrome_web_icon = iconUrl;
            payload.firefox_icon = iconUrl;

            if (bannerUrl) {
                payload.big_picture = bannerUrl;
                payload.chrome_web_image = bannerUrl;
            }

            if (buttons.length > 0) {
                payload.buttons = buttons;
                payload.web_buttons = buttons;
            }

            const response = await axios.post('https://onesignal.com/api/v1/notifications', payload, {
                headers: {
                    'Content-Type': 'application/json; charset=utf-8',
                    'Authorization': `Key ${this.apiKey}`
                },
                timeout: 10000
            });

            if (response.data && response.data.id) {
                console.log(`[OneSignal] Sent notification ${response.data.id} to user ${userId}`);
                return true;
            }
            return false;
        } catch (err: any) {
            const errData = err.response?.data;
            const errorMsg = errData ? JSON.stringify(errData) : err.message;
            console.error('[OneSignal] Send failed:', errorMsg);

            // Clean up invalid tokens from database
            try {
                const invalidIds = errData?.errors?.invalid_player_ids || errData?.errors?.invalid_subscription_ids;
                if (Array.isArray(invalidIds) && invalidIds.length > 0) {
                    const { prisma } = require('../prisma');
                    await prisma.device_tokens.deleteMany({
                        where: { token: { in: invalidIds } }
                    });
                    console.log(`[OneSignal] Purged ${invalidIds.length} invalid token(s) from DB.`);
                }
            } catch (_) {}

            // If it failed due to invalid subscription/player IDs, retry targeting external_id alone
            if (payload && (errData?.errors?.invalid_player_ids || errData?.errors?.invalid_subscription_ids)) {
                try {
                    const retryPayload = { ...payload };
                    delete retryPayload.include_subscription_ids;
                    delete retryPayload.include_player_ids;

                    const retryRes = await axios.post('https://onesignal.com/api/v1/notifications', retryPayload, {
                        headers: {
                            'Content-Type': 'application/json; charset=utf-8',
                            'Authorization': `Key ${this.apiKey}`
                        },
                        timeout: 10000
                    });
                    if (retryRes.data && retryRes.data.id) {
                        console.log(`[OneSignal] Retry via external_id succeeded: ${retryRes.data.id}`);
                        return true;
                    }
                } catch (retryErr: any) {
                    console.error('[OneSignal] Retry failed:', retryErr.message || retryErr);
                }
            }

            return false;
        }
    }
}
