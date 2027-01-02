import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { trackGrowthEvent } from '../services/growthAnalytics';
import { sanitizePhotoUrl, isPhotoPrivacyShieldEnabled, isNotificationPhotoBlurred, areUsersConnected, getBlockedUserIdSet } from '../utils/photoUrl';
import { getApprovedVerificationUserIds, hasMetadataIdVerification } from '../utils/idVerification';
import { isFemaleUser } from '../utils/gender';

export interface InteractionVisitorsDeps {
    getLocationString: (u: any) => string;
}

export function createInteractionVisitorsRouter({ getLocationString }: InteractionVisitorsDeps) {
    const router = express.Router();

    // Record Profile View
    router.post('/view', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;
            const { targetId } = req.body;

            if (!targetId || userId === targetId) return res.sendStatus(200);

            const block = await prisma.blocks.findFirst({
                where: {
                    OR: [
                        { blocker_id: userId, blocked_id: targetId },
                        { blocker_id: targetId, blocked_id: userId }
                    ]
                }
            });
            if (block) return res.sendStatus(200);

            trackGrowthEvent('profile_viewed', { userId, metadata: { targetId } }).catch(() => {});

            const existingView = await prisma.interactions.findUnique({
                where: {
                    from_user_id_to_user_id_type: {
                        from_user_id: userId,
                        to_user_id: targetId,
                        type: 'VIEW'
                    }
                },
                select: { created_at: true }
            });
            const viewedWithinCooldown = Boolean(
                existingView?.created_at && (Date.now() - new Date(existingView.created_at).getTime() < 12 * 60 * 60 * 1000)
            );

            await prisma.interactions.upsert({
                where: {
                    from_user_id_to_user_id_type: {
                        from_user_id: userId,
                        to_user_id: targetId,
                        type: 'VIEW'
                    }
                },
                update: { created_at: new Date() },
                create: {
                    from_user_id: userId,
                    to_user_id: targetId,
                    type: 'VIEW',
                    status: 'seen'
                }
            });

            if (!viewedWithinCooldown) {
                try {
                    const viewer = await prisma.users.findUnique({
                        where: { id: userId },
                        select: {
                            full_name: true,
                            avatar_url: true,
                            profiles: { select: { photos: true, metadata: true } }
                        }
                    });

                    if (viewer) {
                        const viewerName = viewer.full_name || "Someone";
                        const msg = `${viewerName} viewed your profile! 👀`;

                        const dbNotif = await prisma.notifications.create({
                            data: {
                                user_id: targetId,
                                type: 'view',
                                message: msg,
                                data: { fromUserId: userId }
                            }
                        });

                        const meta = (viewer.profiles?.metadata as any) || {};
                        const connected = await areUsersConnected(prisma, userId, targetId);
                        const isShielded = isNotificationPhotoBlurred(meta, connected);
                        let rawPhotoUrl = viewer.avatar_url || (viewer.profiles?.photos as any)?.[0] || null;
                        if (rawPhotoUrl && rawPhotoUrl.startsWith('data:image')) {
                            rawPhotoUrl = null;
                        }
                        const fromUserPhoto = isShielded
                            ? null
                            : (rawPhotoUrl
                                ? sanitizePhotoUrl(rawPhotoUrl, viewerName)
                                : `https://ui-avatars.com/api/?name=${encodeURIComponent(viewerName)}&background=random&color=fff&size=256`);

                        const { getIO } = require('../socket');
                        const io = getIO();
                        io.to(targetId).emit('notification:new', {
                            id: dbNotif?.id,
                            type: 'view',
                            message: msg,
                            timestamp: new Date(),
                            fromUserId: userId,
                            fromUserName: viewerName,
                            fromUserPhoto: fromUserPhoto,
                            isBlurred: isShielded
                        });
                        io.to(targetId).emit('visitor:new', {
                            fromUserId: userId,
                            fromUserName: viewerName,
                            fromUserPhoto: fromUserPhoto,
                            isBlurred: isShielded,
                            viewedAt: new Date()
                        });

                        try {
                            const { NotificationService } = require('../services/notification');
                            NotificationService.getInstance().sendToUser(
                                targetId,
                                `${viewerName}`,
                                `viewed your profile! 👀`,
                                {
                                    type: 'view',
                                    from: userId,
                                    screen: 'visitors',
                                    fromUserId: userId,
                                    fromUserName: viewerName,
                                    fromUserPhoto: fromUserPhoto,
                                    isBlurred: isShielded,
                                    url: `/dashboard?tab=matches&viewProfile=${userId}`
                                }
                            ).catch((e: any) => console.warn("Push failed in view profile", e));
                        } catch (pushErr) {
                            console.warn("Failed to dispatch profile view push:", pushErr);
                        }
                    }
                } catch (viewNotifErr) {
                    console.error("Failed to notify profile view:", viewNotifErr);
                }
            }

            res.json({ success: true });
        } catch (e) {
            console.error("View Profile Error", e);
            res.status(500).json({ error: "Failed" });
        }
    });

    // Get Profile Visitors (Who viewed me)
    router.get('/visitors', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;

            const user = await prisma.users.findUnique({
                where: { id: userId }, select: { is_premium: true, gender: true }
            });
            const isPremium = Boolean(user?.is_premium || isFemaleUser(user));

            const visitors = await prisma.interactions.findMany({
                where: {
                    to_user_id: userId,
                    type: 'VIEW'
                },
                orderBy: { created_at: 'desc' },
                take: 20,
                include: {
                    users_interactions_from_user_idTousers: {
                        include: { profiles: true }
                    }
                }
            });

            const visitorUserIds = visitors.map(r => r.users_interactions_from_user_idTousers?.id).filter(Boolean) as string[];
            const [acceptedVisitorConns, blockedVisitorIds, approvedVisitorIds] = await Promise.all([
                prisma.interactions.findMany({
                    where: {
                        OR: [
                            { from_user_id: userId, status: { in: ['accepted', 'connected'] } },
                            { to_user_id: userId, status: { in: ['accepted', 'connected'] } }
                        ]
                    },
                    select: { from_user_id: true, to_user_id: true }
                }),
                getBlockedUserIdSet(prisma, userId),
                getApprovedVerificationUserIds(visitorUserIds)
            ]);
            const connectedVisitorIds = new Set(
                acceptedVisitorConns.flatMap(i => [i.from_user_id, i.to_user_id]).filter(id => id !== userId)
            );

            const formattedVisitors = visitors.map(r => {
                const u = r.users_interactions_from_user_idTousers;
                if (!u || blockedVisitorIds.has(u.id) || u.is_banned) return null;
                const isDeactivated = u.is_deactivated && (!u.deactivated_until || new Date(u.deactivated_until) > new Date());
                if (isDeactivated) return null;

                const meta = (u.profiles?.metadata as any) || {};
                const isIdVerified = approvedVisitorIds.has(u.id) || hasMetadataIdVerification(meta);
                const isPhotoPrivacyShield = isPhotoPrivacyShieldEnabled(meta) && !connectedVisitorIds.has(u.id);
                const isBlurred = !isPremium || isPhotoPrivacyShield;

                return {
                    id: u.id,
                    name: !isPremium ? "???" : (u.full_name || "User"),
                    age: u.age || meta.age,
                    height: meta.height || "Not Specified",
                    photoUrl: isBlurred ? '/avatar-fallback.svg' : sanitizePhotoUrl(u.avatar_url || meta.photos?.[0], u.full_name || u.id),
                    location: getLocationString(u),
                    profession: meta.career?.profession || "Member",
                    isVerified: isIdVerified,
                    isIdVerified,
                    photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                    viewedAt: r.created_at,
                    isBlurred,
                    managed_by: meta.managed_by || meta.managedBy || 'Self',
                    career: meta.career || {},
                    family: meta.family || {},
                    religion: meta.religion || {},
                    horoscope: meta.horoscope || {},
                    lifestyle: meta.lifestyle || {},
                    partnerPreferences: meta.partnerPreferences || {},
                    aboutMe: u.profiles?.raw_prompt || meta.bio || meta.aboutMe || "",
                    expectations: meta.expectations || "",
                    prompt: u.profiles?.raw_prompt || "",
                    dob: meta.dob || null,
                    photos: isPhotoPrivacyShield ? [] : (meta.photos || []).map((p: string) => sanitizePhotoUrl(p, u.full_name || u.id))
                };
            }).filter(Boolean);

            res.json({
                isPremium,
                visitors: formattedVisitors
            });
        } catch (e) {
            console.error("Get Visitors Error", e);
            res.status(500).json({ error: "Failed" });
        }
    });

    return router;
}
