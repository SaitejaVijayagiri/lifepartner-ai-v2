import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { trackFeatureActivity } from '../services/featureAnalytics';
import { sanitizePhotoUrl, isPhotoPrivacyShieldEnabled, isNotificationPhotoBlurred, areUsersConnected, getBlockedUserIdSet } from '../utils/photoUrl';
import { getApprovedVerificationUserIds, hasMetadataIdVerification } from '../utils/idVerification';
import { isFemaleUser } from '../utils/gender';
import { matchCache } from './matches';

export interface InteractionLikesDeps {
    getLocationString: (u: any) => string;
}

export function createInteractionLikesRouter({ getLocationString }: InteractionLikesDeps) {
    const router = express.Router();

    // POST /like
    router.post('/like', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;
            const { toUserId } = req.body;
            if (!toUserId || String(toUserId) === String(userId)) {
                return res.status(400).json({ error: "Invalid like target" });
            }

            const block = await prisma.blocks.findFirst({
                where: {
                    OR: [
                        { blocker_id: userId, blocked_id: toUserId },
                        { blocker_id: toUserId, blocked_id: userId }
                    ]
                }
            });
            if (block) return res.status(403).json({ error: "Cannot interact with blocked user" });

            const existingMatch = typeof (prisma.matches as any)?.findUnique === 'function'
                ? await prisma.matches.findUnique({
                    where: { user_a_id_user_b_id: { user_a_id: userId, user_b_id: toUserId } },
                    select: { is_liked: true }
                }).catch(() => null)
                : null;
            const wasAlreadyLiked = Boolean(existingMatch?.is_liked);

            await prisma.matches.upsert({
                where: {
                    user_a_id_user_b_id: {
                        user_a_id: userId,
                        user_b_id: toUserId
                    }
                },
                update: {
                    is_liked: true,
                    created_at: new Date()
                },
                create: {
                    user_a_id: userId,
                    user_b_id: toUserId,
                    is_liked: true,
                    status: 'pending'
                }
            });

            matchCache.deletePrefix(`${userId}_`);
            matchCache.deletePrefix(`${toUserId}_`);

            if (!wasAlreadyLiked) try {
                const user = await prisma.users.findUnique({
                    where: { id: userId },
                    select: {
                        full_name: true,
                        avatar_url: true,
                        profiles: { select: { photos: true, metadata: true } }
                    }
                });

                if (user) {
                    const myName = user.full_name || "Someone";
                    const msg = `${myName} liked your profile! ❤️`;

                    const dbNotif = await prisma.notifications.create({
                        data: {
                            user_id: toUserId,
                            type: 'like',
                            message: msg,
                            data: { fromUserId: userId }
                        }
                    });

                    const meta = (user.profiles?.metadata as any) || {};
                    const connected = await areUsersConnected(prisma, userId, toUserId);
                    const isShielded = isNotificationPhotoBlurred(meta, connected);
                    let rawPhotoUrl = user.avatar_url || (user.profiles?.photos as any)?.[0] || null;
                    if (rawPhotoUrl && rawPhotoUrl.startsWith('data:image')) {
                        rawPhotoUrl = null;
                    }
                    const fromUserPhoto = isShielded
                        ? null
                        : (rawPhotoUrl
                            ? sanitizePhotoUrl(rawPhotoUrl, myName)
                            : `https://ui-avatars.com/api/?name=${encodeURIComponent(myName)}&background=random&color=fff&size=256`);

                    const { getIO } = require('../socket');
                    const io = getIO();
                    io.to(toUserId).emit('notification:new', {
                        id: dbNotif?.id,
                        type: 'like',
                        message: msg,
                        timestamp: new Date(),
                        fromUserId: userId,
                        fromUserName: myName,
                        fromUserPhoto: fromUserPhoto,
                        isBlurred: isShielded
                    });
                    io.to(toUserId).emit('like:new', {
                        fromUserId: userId,
                        fromUserName: myName,
                        fromUserPhoto: fromUserPhoto,
                        isBlurred: isShielded,
                        likedAt: new Date()
                    });

                    const { NotificationService } = await import('../services/notification');
                    NotificationService.getInstance().sendToUser(
                        toUserId,
                        "New Profile Like! ❤️",
                        msg,
                        {
                            type: 'like',
                            from: userId,
                            screen: 'matches',
                            fromUserId: userId,
                            fromUserName: myName,
                            fromUserPhoto,
                            isBlurred: isShielded,
                            url: `/dashboard?tab=matches&viewProfile=${userId}`
                        }
                    ).catch((e: any) => console.warn("Push failed in like", e));
                }
            } catch (notifErr) {
                console.error("Failed to notify profile like:", notifErr);
            }

            trackFeatureActivity('match_request', { userId, req, action: 'like_profile', throttleMs: 10_000 }).catch(() => {});
            res.json({ success: true, message: "Profile Liked!" });
        } catch (e) {
            console.error("Like Error", e);
            res.status(500).json({ error: "Failed to send like" });
        }
    });

    // DELETE /like/:toUserId
    router.delete('/like/:toUserId', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;
            const { toUserId } = req.params;

            await prisma.matches.updateMany({
                where: {
                    user_a_id: userId,
                    user_b_id: toUserId
                },
                data: {
                    is_liked: false
                }
            });

            matchCache.deletePrefix(`${userId}_`);
            matchCache.deletePrefix(`${toUserId}_`);

            res.json({ success: true, message: "Like revoked" });
        } catch (e) {
            console.error("Revoke Like Error", e);
            res.status(500).json({ error: "Failed to revoke like" });
        }
    });

    // GET /who-liked-me - Premium Feature
    router.get('/who-liked-me', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;

            const user = await prisma.users.findUnique({
                where: { id: userId },
                select: { is_premium: true, gender: true }
            });
            const isPremium = Boolean(user?.is_premium || isFemaleUser(user));

            const likes = await prisma.matches.findMany({
                where: {
                    user_b_id: userId,
                    is_liked: true
                },
                orderBy: { created_at: 'desc' },
                take: 50,
                include: {
                    users_matches_user_a_idTousers: {
                        include: { profiles: true }
                    }
                }
            });

            const totalLikes = likes.length;

            const likerIds = likes.map(r => r.users_matches_user_a_idTousers?.id).filter(Boolean) as string[];
            const [acceptedConns, blockedIds, approvedLikeIds] = await Promise.all([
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
                getApprovedVerificationUserIds(likerIds)
            ]);
            const connectedIds = new Set(
                (acceptedConns || []).flatMap(i => [i.from_user_id, i.to_user_id]).filter(id => id !== userId)
            );

            const formattedLikes = likes.map(r => {
                const u = r.users_matches_user_a_idTousers;
                if (!u || blockedIds.has(u.id) || u.is_banned) return null;
                const isDeactivated = u.is_deactivated && (!u.deactivated_until || new Date(u.deactivated_until) > new Date());
                if (isDeactivated) return null;

                const meta = (u.profiles?.metadata as any) || {};
                const isIdVerified = approvedLikeIds.has(u.id) || hasMetadataIdVerification(meta);
                const isPhotoPrivacyShield = isPhotoPrivacyShieldEnabled(meta) && !connectedIds.has(u.id);
                const isBlurred = !isPremium || isPhotoPrivacyShield;

                return {
                    id: u.id,
                    name: !isPremium ? "???" : (u.full_name || "User"),
                    age: u.age || meta.age,
                    height: !isPremium ? "Private" : (meta.height || "Not Specified"),
                    photoUrl: isBlurred ? '/avatar-fallback.svg' : sanitizePhotoUrl(u.avatar_url || meta.photos?.[0], u.full_name || u.id),
                    location: getLocationString(u),
                    profession: meta.career?.profession || "Member",
                    isVerified: isIdVerified,
                    isIdVerified,
                    photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                    isBlurred: isBlurred,
                    managed_by: meta.managed_by || meta.managedBy || 'Self',
                    likedAt: r.created_at,
                    career: isPremium ? (meta.career || {}) : {},
                    family: isPremium ? (meta.family || {}) : {},
                    religion: isPremium ? (meta.religion || {}) : {},
                    horoscope: isPremium ? (meta.horoscope || {}) : {},
                    lifestyle: isPremium ? (meta.lifestyle || {}) : {},
                    partnerPreferences: isPremium ? (meta.partnerPreferences || {}) : {},
                    aboutMe: isPremium ? (u.profiles?.raw_prompt || meta.bio || meta.aboutMe || "") : "",
                    expectations: isPremium ? (meta.expectations || "") : "",
                    prompt: isPremium ? (u.profiles?.raw_prompt || "") : "",
                    dob: isPremium ? (meta.dob || null) : null,
                    photos: isPremium ? (meta.photos || []).map((p: string) => sanitizePhotoUrl(p, u.full_name || u.id)) : []
                };
            }).filter(Boolean);

            res.json({
                isPremium,
                totalLikes: formattedLikes.length,
                likes: formattedLikes
            });
        } catch (e) {
            console.error("Who Liked Me Error", e);
            res.status(500).json({ error: "Failed to fetch likes" });
        }
    });

    return router;
}
