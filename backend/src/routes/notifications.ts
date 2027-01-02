
import express from 'express';
import { prisma } from '../prisma';
import { NotificationService } from '../services/notification';
import { OneSignalService } from '../services/OneSignalService';
import { WebPushService } from '../services/WebPushService';
import { authenticateToken } from '../middleware/auth';
import { adminAuth } from '../middleware/adminAuth';
import { getBlockedUserIdSet } from '../utils/photoUrl';


const router = express.Router();
const notificationService = NotificationService.getInstance();

// 0. Public/Client Notification Config (VAPID Public Key + OneSignal App ID)
router.get('/config', (req, res) => {
    const webPush = WebPushService.getInstance();
    const oneSignal = OneSignalService.getInstance();
    res.json({
        vapidPublicKey: webPush.getPublicKey(),
        onesignalAppId: oneSignal.getAppId() || process.env.NEXT_PUBLIC_ONESIGNAL_APP_ID || '',
        onesignalEnabled: oneSignal.isReady()
    });
});

// 1. Register Token / WebPush Subscription / OneSignal ID
router.post('/register', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        let { token, platform, subscription } = req.body;

        // If a WebPush subscription object is passed, validate structure (do NOT send a silent
        // push ping here — silent pushes violate userVisibleOnly and cause browsers to revoke
        // permissions or transiently reject valid endpoints; dead endpoints are pruned on send).
        if (subscription && typeof subscription === 'object') {
            let endpointValid = false;
            if (typeof subscription.endpoint === 'string') {
                try {
                    const parsedEp = new URL(subscription.endpoint);
                    endpointValid = parsedEp.protocol === 'https:';
                } catch {
                    endpointValid = false;
                }
            }
            const hasKeys = Boolean(
                subscription.keys &&
                typeof subscription.keys.p256dh === 'string' &&
                subscription.keys.p256dh.length > 10 &&
                typeof subscription.keys.auth === 'string' &&
                subscription.keys.auth.length > 5
            );
            if (!endpointValid || !hasKeys) {
                return res.status(400).json({ error: "Invalid WebPush subscription object" });
            }
            token = JSON.stringify(subscription);
            platform = platform || 'webpush';
        }

        if (!token) return res.status(400).json({ error: "Token or subscription required" });

        // Upsert (DO NOTHING on conflict)
        // Schema: @@id([user_id, token])
        await prisma.device_tokens.upsert({
            where: {
                user_id_token: { user_id: userId, token }
            },
            create: {
                user_id: userId,
                token,
                platform: platform || 'android'
            },
            update: {} // Do nothing if exists
        });

        // Ensure push_notifications_enabled is set to true in profile metadata
        try {
            const profile = await prisma.profiles.findUnique({ where: { user_id: userId } });
            if (profile) {
                const meta = (profile.metadata as any) || {};
                if (meta.push_notifications_enabled === false) {
                    await prisma.profiles.update({
                        where: { user_id: userId },
                        data: { metadata: { ...meta, push_notifications_enabled: true } }
                    });
                }
            }
        } catch (_) {}

        res.json({ success: true });
    } catch (e: any) {
        if (e?.code === 'P2002') {
            return res.json({ success: true });
        }
        console.error("Token Register Error", e?.message || e);
        res.status(500).json({ error: "Failed" });
    }
});

// 2. Status Check (Admin: Firebase initialization + device token debug)
router.get('/status', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const tokenCount = await prisma.device_tokens.count();
        const myTokens = await prisma.device_tokens.findMany({ where: { user_id: userId } });

        res.json({
            firebaseInitialized: notificationService.isReady(),
            hasFirebaseEnvVar: !!process.env.FIREBASE_SERVICE_ACCOUNT,
            totalDeviceTokens: tokenCount,
            myTokens: myTokens.map((t: any) => ({ platform: t.platform, tokenPrefix: t.token.substring(0, 20) + '...' }))
        });
    } catch (e) {
        res.status(500).json({ error: "Failed" });
    }
});

// 3. Test Push (Admin Only)
router.post('/test', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const { title, body, type, templateId } = req.body;

        if (type === 'female_curiosity' || type === 'witty_reengagement') {
            const { FEMALE_CURIOSITY_TEMPLATES } = require('../services/curiosityPush');
            let bannerUrl = "/images/campaigns/female_gentleman_admirer.png";
            let pushTitle = title || "👀 Someone in your city viewed your profile...";
            let pushBody = body || "A verified gentleman spent over 3 minutes reading through your bio and values. Tap to see who's interested! ✨";
            let targetUrl = "/dashboard?tab=matches";

            if (templateId) {
                const found = FEMALE_CURIOSITY_TEMPLATES.find((t: any) => t.id === templateId);
                if (found) {
                    pushTitle = title || found.title('Aditi', 'Mumbai');
                    pushBody = body || found.body('Aditi', 'Mumbai', 35);
                    bannerUrl = found.bannerUrl;
                    targetUrl = found.targetUrl;
                }
            } else if (type === 'witty_reengagement' && !title) {
                bannerUrl = "/images/campaigns/lunch.png";
                pushTitle = "Eating Masala Dosa alone? 🍛";
                pushBody = "Your future partner is doing the same. Swipe matches now!";
            }

            await notificationService.sendToUser(userId, pushTitle, pushBody, {
                type: 'witty_reengagement',
                screen: targetUrl.includes('requests') ? 'requests' : 'matches',
                url: targetUrl,
                bannerUrl
            });
            try {
                const { getIO } = require('../socket');
                const io = getIO();
                io.to(userId).emit('notification:new', {
                    id: `sample-${Date.now()}`,
                    type: 'witty_reengagement',
                    message: pushTitle,
                    body: pushBody,
                    bannerUrl,
                    timestamp: new Date()
                });
            } catch (_) {}
        } else {
            await notificationService.sendToUser(userId, title || "Test Notification", body || "This is a test from LifePartner AI");
        }

        res.json({ success: true, message: "Notification queued" });
    } catch (e) {
        console.error("Test Push Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// 2b. Get all Curiosity Push Templates (Admin Only)
router.get('/curiosity-templates', authenticateToken, adminAuth, (req, res) => {
    try {
        const { FEMALE_CURIOSITY_TEMPLATES } = require('../services/curiosityPush');
        res.json({
            success: true,
            femaleTemplates: FEMALE_CURIOSITY_TEMPLATES.map((t: any) => ({
                id: t.id,
                category: t.category,
                sampleTitle: t.title('Priya', 'Bengaluru'),
                sampleBody: t.body('Priya', 'Bengaluru', 40),
                bannerUrl: t.bannerUrl,
                targetUrl: t.targetUrl
            }))
        });
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

// 2c. Broadcast Push Notification to Multiple Users / Everyone (Admin Only)
router.post('/broadcast', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const { target = 'all', title, body, templateId, bannerUrl, dryRun = false } = req.body;

        const whereClause: any = {
            is_banned: false,
            AND: [
                {
                    OR: [
                        { is_deactivated: false },
                        { is_deactivated: null },
                        { AND: [{ deactivated_until: { not: null } }, { deactivated_until: { lt: new Date() } }] }
                    ]
                }
            ]
        };

        if (target === 'female') {
            whereClause.AND.push({
                OR: [
                    { gender: 'Female' },
                    { gender: 'female' },
                    { gender: 'FEMALE' }
                ]
            });
        } else if (target === 'male') {
            whereClause.AND.push({
                OR: [
                    { gender: 'Male' },
                    { gender: 'male' },
                    { gender: 'MALE' }
                ]
            });
        } else if (target === 'with_tokens') {
            whereClause.device_tokens = { some: {} };
        }

        const candidateUsers = await prisma.users.findMany({
            where: whereClause,
            take: 2500,
            select: {
                id: true,
                full_name: true,
                gender: true,
                city: true,
                location_name: true,
                device_tokens: { select: { platform: true } },
                profiles: { select: { metadata: true } }
            }
        });

        if (dryRun) {
            return res.json({
                success: true,
                dryRun: true,
                matchedUsers: candidateUsers.length,
                usersWithTokens: candidateUsers.filter(u => u.device_tokens.length > 0).length,
                target
            });
        }

        const ns = NotificationService.getInstance();
        const { generateCuriosityPush, FEMALE_CURIOSITY_TEMPLATES } = require('../services/curiosityPush');
        const { resolveUserTimezone } = require('../services/timezoneHelper');

        // Execute broadcast asynchronously in background
        (async () => {
            let dispatched = 0;
            for (const targetUser of candidateUsers) {
                try {
                    const isFemale = (targetUser.gender || '').toLowerCase() === 'female';
                    const meta = (targetUser.profiles?.metadata as any) || {};
                    let pushTitle = title;
                    let pushBody = body;
                    let pushBanner = bannerUrl;
                    let targetUrl = '/dashboard?tab=matches';

                    if (templateId) {
                        const t = FEMALE_CURIOSITY_TEMPLATES.find((tpl: any) => tpl.id === templateId);
                        if (t) {
                            const name = targetUser.full_name?.split(' ')[0] || 'there';
                            const city = meta.location?.city || targetUser.city || targetUser.location_name || 'your city';
                            pushTitle = pushTitle || t.title(name, city);
                            pushBody = pushBody || t.body(name, city, 35);
                            pushBanner = pushBanner || t.bannerUrl;
                            targetUrl = t.targetUrl;
                        }
                    } else if (!pushTitle) {
                        const userTz = resolveUserTimezone(targetUser);
                        const autoPush = generateCuriosityPush(
                            targetUser.full_name,
                            meta.location?.city || targetUser.city || targetUser.location_name,
                            0,
                            25,
                            isFemale ? 'verified bachelors' : 'verified women',
                            targetUser.gender,
                            userTz,
                            new Date(),
                            {
                                userId: targetUser.id,
                                country: meta.location?.country || null,
                                religion: meta.religion?.religion || null
                            }
                        );
                        pushTitle = autoPush.title;
                        pushBody = autoPush.body;
                        pushBanner = autoPush.bannerUrl;
                        targetUrl = autoPush.targetUrl;
                    }

                    // 1. In-app database record
                    await prisma.notifications.create({
                        data: {
                            user_id: targetUser.id,
                            type: 'witty_reengagement',
                            message: pushTitle,
                            data: {
                                body: pushBody,
                                bannerUrl: pushBanner,
                                clicked: false
                            }
                        }
                    }).catch(() => {});

                    // 2. Hardware push delivery via WebPush / FCM / OneSignal
                    await ns.sendToUser(targetUser.id, pushTitle, pushBody, {
                        type: 'witty_reengagement',
                        screen: targetUrl.includes('requests') ? 'requests' : 'matches',
                        url: targetUrl,
                        bannerUrl: pushBanner
                    });

                    // 3. Realtime Socket delivery if user is online
                    try {
                        const { getIO } = require('../socket');
                        const io = getIO();
                        io.to(targetUser.id).emit('notification:new', {
                            id: `broadcast-${Date.now()}`,
                            type: 'witty_reengagement',
                            message: pushTitle,
                            body: pushBody,
                            bannerUrl: pushBanner,
                            timestamp: new Date()
                        });
                    } catch (_) {}

                    dispatched++;
                    await new Promise(r => setTimeout(r, 60));
                } catch (err) {
                    console.error(`[Broadcast Error] Failed for ${targetUser.id}:`, err);
                }
            }
            console.log(`[Broadcast Completed] Dispatched to ${dispatched}/${candidateUsers.length} users.`);
        })().catch(err => console.error('[Broadcast Task Fatal]:', err));

        res.json({
            success: true,
            message: `Broadcast initiated for ${candidateUsers.length} users`,
            matchedUsers: candidateUsers.length,
            usersWithTokens: candidateUsers.filter(u => u.device_tokens.length > 0).length,
            target
        });
    } catch (e: any) {
        console.error("Broadcast Push Error", e);
        res.status(500).json({ error: e.message || "Failed" });
    }
});

// Admin Route: Trigger or Test Weekly Curated Top Matches for Females
router.post('/trigger-weekly-curated-matches', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const { dryRun = false, forceSend = false, targetEmail } = req.body || {};
        const { runWeeklyCuratedMatchesCampaign } = require('../services/weeklyCuratedMatches');

        const result = await runWeeklyCuratedMatchesCampaign({
            dryRun: Boolean(dryRun),
            forceSend: Boolean(forceSend),
            targetEmail: typeof targetEmail === 'string' ? targetEmail : undefined
        });

        res.json({
            success: true,
            message: "Weekly curated matches campaign executed",
            result
        });
    } catch (e: any) {
        console.error("Trigger Weekly Curated Matches Error", e);
        res.status(500).json({ error: e.message || "Failed" });
    }
});

// 3. Get All Notifications
router.get('/', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        // Single query — fetch notifications and derive unread count in one shot, ignoring re-engagement push logs
        const notifications = await prisma.notifications.findMany({
            where: { user_id: userId, type: { not: 'witty_reengagement' } },
            orderBy: { created_at: 'desc' },
            take: 50
        });

        const unreadCount = notifications.filter((n: any) => !n.is_read).length;

        res.json({ notifications, unreadCount });
    } catch (e) {
        console.error("Get Notifications Error", e);
        res.status(500).json({ error: "Failed" });
    }
});


// 4. Mark Read
router.put('/:id/read', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { id } = req.params;

        // updateMany to ensure ownership check via where clause
        await prisma.notifications.updateMany({
            where: {
                id,
                user_id: userId
            },
            data: { is_read: true }
        });

        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: "Failed" });
    }
});

// 5. Unregister Token (disable push notifications)
router.delete('/unregister', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { token } = req.body || {};

        if (token) {
            await prisma.device_tokens.deleteMany({
                where: { user_id: userId, token }
            });
        } else {
            await prisma.device_tokens.deleteMany({
                where: { user_id: userId }
            });
        }

        // Persist push_notifications_enabled: false in profile metadata
        try {
            const profile = await prisma.profiles.findUnique({ where: { user_id: userId } });
            if (profile) {
                const meta = (profile.metadata as any) || {};
                await prisma.profiles.update({
                    where: { user_id: userId },
                    data: { metadata: { ...meta, push_notifications_enabled: false } }
                });
            }
        } catch (_) {}

        res.json({ success: true });
    } catch (e) {
        console.error("Token Unregister Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// 6. Mark All Read
router.put('/read-all', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        await prisma.notifications.updateMany({
            where: { user_id: userId },
            data: { is_read: true }
        });

        res.json({ success: true });
    } catch (e) {
        res.status(500).json({ error: "Failed" });
    }
});

// 7. Delete a single notification
router.delete('/:id', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { id } = req.params;

        await prisma.notifications.deleteMany({
            where: { id, user_id: userId }
        });

        res.json({ success: true });
    } catch (e) {
        console.error("Delete Notification Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// 8. Track Push Notification Click (Public endpoint for Service Worker background reporting)
router.post('/:id/click', async (req: any, res) => {
    try {
        const { id } = req.params;
        if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
            return res.status(400).json({ error: "Invalid notification ID" });
        }
        const safeAction = typeof req.body?.action === 'string' ? req.body.action.slice(0, 64) : 'click';

        const notification = await prisma.notifications.findUnique({
            where: { id }
        });

        if (!notification) {
            return res.status(404).json({ error: "Notification not found" });
        }

        const currentData = (notification.data as any) || {};

        await prisma.notifications.update({
            where: { id },
            data: {
                is_read: true,
                data: {
                    ...currentData,
                    clicked: true,
                    clickedAt: new Date().toISOString(),
                    clickAction: safeAction
                }
            }
        });

        console.log(`[Notification Tracker] Recorded click for notification ${id} (Action: ${safeAction})`);
        res.json({ success: true });
    } catch (e) {
        console.error("Track Click Error", e);
        res.status(500).json({ error: "Failed to record click" });
    }
});

// 9. Campaign Stats (Admin Only)
router.get('/campaign-stats', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const recentCampaigns = await prisma.notifications.findMany({
            where: { type: 'witty_reengagement' },
            orderBy: { created_at: 'desc' },
            take: 50,
            select: {
                id: true,
                user_id: true,
                message: true,
                created_at: true,
                data: true
            }
        });

        const totalSent = await prisma.notifications.count({
            where: { type: 'witty_reengagement' }
        });
        const clickedRows = await prisma.$queryRaw<Array<{ clicked_count: number }>>`
            SELECT COUNT(*)::int AS clicked_count
            FROM notifications
            WHERE type = 'witty_reengagement' AND (data->>'clicked')::boolean = true
        `.catch(() => [{ clicked_count: 0 }]);
        const totalClicked = Number(clickedRows?.[0]?.clicked_count || 0);
        const ctr = totalSent > 0 ? ((totalClicked / totalSent) * 100).toFixed(2) + '%' : '0%';

        // Breakdown by action from recent sample + aggregate
        const actionBreakdown: Record<string, number> = {};
        recentCampaigns.forEach((n: any) => {
            const d = (n.data as any) || {};
            if (d.clicked === true) {
                const action = d.clickAction || 'body_click';
                actionBreakdown[action] = (actionBreakdown[action] || 0) + 1;
            }
        });

        res.json({
            totalSent,
            totalClicked,
            ctr,
            actionBreakdown,
            recentCampaigns: recentCampaigns.map((n: any) => {
                const d = (n.data as any) || {};
                return {
                    id: n.id,
                    userId: n.user_id,
                    title: n.message,
                    sentAt: n.created_at,
                    clicked: !!d.clicked,
                    clickedAt: d.clickedAt || null,
                    action: d.clickAction || null
                };
            })
        });
    } catch (e) {
        console.error("Get Campaign Stats Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

/**
 * GET /api/notifications/smart-reengagement
 * Dynamic re-engagement notification generator for active user sessions
 */
router.get('/smart-reengagement', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const [user, profile, blockedIds] = await Promise.all([
            prisma.users.findUnique({ where: { id: userId }, select: { full_name: true, coins: true, gender: true } }),
            prisma.profiles.findUnique({ where: { user_id: userId }, select: { metadata: true } }),
            getBlockedUserIdSet(prisma, userId)
        ]);

        const myGender = String(user?.gender || '').trim().toLowerCase();
        const oppositeGender = myGender === 'male' ? 'female' : myGender === 'female' ? 'male' : null;
        const excludeIds = Array.from(new Set([userId, ...blockedIds]));

        const activeMatch = await prisma.users.findFirst({
            where: {
                id: { notIn: excludeIds },
                avatar_url: { not: null },
                is_banned: { not: true },
                OR: [
                    { is_deactivated: false },
                    { is_deactivated: null },
                    { deactivated_until: { lt: new Date() } }
                ],
                ...(oppositeGender ? { gender: { equals: oppositeGender, mode: 'insensitive' as const } } : {})
            },
            select: { full_name: true, city: true }
        });

        const prompts = [];

        if (activeMatch) {
            prompts.push({
                id: 'prompt_match',
                type: 'match_alert',
                title: `✨ High Compatibility Match Active!`,
                message: `${activeMatch.full_name || 'A verified single'} in ${activeMatch.city || 'your area'} is currently active!`,
                actionText: 'View Match',
                actionUrl: '/dashboard'
            });
        }

        prompts.push({
            id: 'prompt_speed_date',
            type: 'speed_date',
            title: '🔴 Live Speed Dating Roulette',
            message: 'Singles are waiting in the 3-minute quick date queue. Jump in now!',
            actionText: 'Join Live',
            actionUrl: '/dashboard'
        });

        return res.json({
            success: true,
            count: prompts.length,
            notifications: prompts
        });
    } catch (e: any) {
        return res.status(500).json({ error: 'Failed to generate re-engagement notifications' });
    }
});

/**
 * RFC 8058 One-Click Email Unsubscribe (supports unauthenticated POST from Gmail/Yahoo
 * mail clients plus friendly GET confirmation link).
 */
router.all('/unsubscribe', async (req: any, res) => {
    try {
        const email = String(req.query?.email || req.body?.email || '').trim().toLowerCase();
        const sig = String(req.query?.sig || req.body?.sig || '').trim();
        if (!email || !sig) {
            return res.status(400).json({ error: 'Missing email or signature' });
        }

        const { EmailService } = require('../services/email');
        const crypto = require('crypto');
        const expected = EmailService.signUnsubscribeEmail(email);
        const sigBuf = Buffer.from(sig);
        const expBuf = Buffer.from(expected);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
            return res.status(403).json({ error: 'Invalid unsubscribe signature' });
        }

        const user = await prisma.users.findFirst({
            where: { email: { equals: email, mode: 'insensitive' as const } },
            select: { id: true, profiles: { select: { metadata: true } } }
        });
        if (user && user.profiles) {
            const meta = (user.profiles.metadata as any) || {};
            await prisma.profiles.update({
                where: { user_id: user.id },
                data: {
                    metadata: {
                        ...meta,
                        email_unsubscribed: true,
                        marketing_emails_enabled: false,
                        unsubscribed_at: new Date().toISOString()
                    }
                }
            }).catch(() => {});
        }

        if (req.method === 'GET') {
            return res
                .status(200)
                .setHeader('Content-Type', 'text/html; charset=utf-8')
                .send('<!doctype html><html><body style="font-family:system-ui,sans-serif;text-align:center;padding:48px;"><h2>Unsubscribed</h2><p>You will no longer receive promotional emails from LifePartner AI.</p><p><a href="https://www.lifepartnerai.in/dashboard">Return to LifePartner AI</a></p></body></html>');
        }
        return res.status(200).json({ success: true });
    } catch (e: any) {
        console.error('[Unsubscribe Error]:', e?.message || e);
        return res.status(500).json({ error: 'Failed to process unsubscribe' });
    }
});

export default router;
