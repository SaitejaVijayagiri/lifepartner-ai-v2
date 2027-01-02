import express from 'express';
import { Prisma } from '@prisma/client';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma';
import { upload } from '../middleware/upload';
import { authenticateToken } from '../middleware/auth';
import { sanitizeContent } from '../utils/contentFilter';
import { trackFeatureActivity } from '../services/featureAnalytics';
import { sanitizePhotoUrl, isPhotoPrivacyShieldEnabled, isNotificationPhotoBlurred, redactStoriesIfBlurred, getBlockedUserIdSet, getConnectedUserIdSet, areUsersConnected } from '../utils/photoUrl';
import { deleteFromCloudinary } from '../services/cloudinaryStorage';
import { uploadBufferToR2, deleteFromR2 } from '../services/r2Storage';
import { isStory24hActive, isStoryActive, filterActive24hStories, filterActiveStories, mergeStoriesHelper } from '../utils/story';
import { getApprovedVerificationUserIds, hasMetadataIdVerification } from '../utils/idVerification';

export interface ProfileStoriesDeps {
    getSupabase: () => any;
    logDebug: (msg: string, data?: any) => void;
}

const DUPLICATE_STORY_WINDOW_MS = 10 * 60 * 1000;
const DUPLICATE_SOURCE_WINDOW_MS = 5 * 60 * 1000;
const userStoryLocks = new Map<string, Promise<void>>();

async function withUserStoryLock<T>(userId: string, fn: () => Promise<T>): Promise<T> {
    const prev = userStoryLocks.get(userId) || Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const chained = prev.then(() => current);
    userStoryLocks.set(userId, chained);
    await prev;
    try {
        return await fn();
    } finally {
        release();
        if (userStoryLocks.get(userId) === chained) {
            userStoryLocks.delete(userId);
        }
    }
}

function buildOverlaySignature(body: any): string {
    const parts = {
        audience: body?.audience === 'connections' ? 'connections' : 'all',
        music: typeof body?.music === 'string' ? body.music.trim() : '',
        texts: typeof body?.texts === 'string' ? body.texts.trim() : '',
        stickers: typeof body?.stickers === 'string' ? body.stickers.trim() : ''
    };
    return crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16);
}

export function createProfileStoriesRouter({ getSupabase, logDebug }: ProfileStoriesDeps) {
    const router = express.Router();

// 5a. GET /stories/feed (Get active stories from opposite-gender users only, ordered by unviewed/connected/recency)
router.get('/feed', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const me = await prisma.users.findUnique({
            where: { id: userId },
            select: { gender: true, profiles: { select: { metadata: true } } }
        });

        if (!me) return res.status(404).json({ error: 'User not found' });

        const callerMeta: any = (me as any)?.profiles?.metadata || {};
        const mutedSet = new Set<string>(
            Array.isArray(callerMeta?.muted_users) ? callerMeta.muted_users.map(String) : []
        );

        // Determine opposite gender for cross-gender story feed (case-insensitive)
        const myGender = (me.gender || '').toLowerCase();
        let oppositeGenders: string[] = [];
        if (myGender === 'male') oppositeGenders = ['Female', 'female', 'FEMALE'];
        else if (myGender === 'female') oppositeGenders = ['Male', 'male', 'MALE'];
        // If gender is unset/other, show all

        const whereClause: any = {
            id: { not: userId }, // Exclude self
            is_banned: false,
            OR: [
                { is_deactivated: false },
                { is_deactivated: null },
                { deactivated_until: { lt: new Date() } }
            ]
        };
        if (oppositeGenders.length > 0) {
            whereClause.gender = { in: oppositeGenders };
        }

        // Filter at SQL level to users who actually have non-empty stories instead of scanning 500k+ rows in JS RAM
        const activeStoryUsersRaw = typeof (prisma as any).$queryRaw === 'function'
            ? await prisma.$queryRaw<Array<{ id: string }>>`
                SELECT u.id
                FROM users u
                INNER JOIN profiles p ON p.user_id = u.id
                WHERE u.id != ${userId}::uuid
                  AND COALESCE(u.is_banned, false) = false
                  AND (COALESCE(u.is_deactivated, false) = false OR (u.deactivated_until IS NOT NULL AND u.deactivated_until < NOW()))
                  AND (
                      ${oppositeGenders.length > 0 ? Prisma.sql`u.gender IN (${Prisma.join(oppositeGenders)})` : Prisma.sql`TRUE`}
                  )
                  AND (
                      (p.stories IS NOT NULL AND jsonb_typeof(p.stories::jsonb) = 'array' AND jsonb_array_length(p.stories::jsonb) > 0)
                      OR (p.metadata IS NOT NULL AND jsonb_typeof(p.metadata->'stories') = 'array' AND jsonb_array_length((p.metadata->'stories')::jsonb) > 0)
                  )
                ORDER BY p.updated_at DESC NULLS LAST
                LIMIT 120
            `.catch(() => null)
            : null;

        const storyUserIds = Array.isArray(activeStoryUsersRaw) ? activeStoryUsersRaw.map(r => r.id) : null;
        if (Array.isArray(storyUserIds) && storyUserIds.length === 0) {
            return res.json({ feed: [] });
        }

        const [blockedIds, connectedIds, usersWithStories] = await Promise.all([
            getBlockedUserIdSet(prisma, userId),
            getConnectedUserIdSet(prisma, userId),
            prisma.users.findMany({
                where: storyUserIds ? { id: { in: storyUserIds } } : whereClause,
                ...(storyUserIds ? {} : { take: 250 }),
                select: {
                    id: true,
                    full_name: true,
                    avatar_url: true,
                    profiles: { select: { stories: true, metadata: true } }
                },
            })
        ]);

        const now = new Date();
        const feed: any[] = [];
        const approvedStoryUserIds = await getApprovedVerificationUserIds(
            usersWithStories.map(u => u.id).filter(Boolean)
        );

        for (const user of usersWithStories) {
            if (blockedIds.has(user.id) || mutedSet.has(user.id)) continue;
            // Stories can be in profiles.stories column OR profiles.metadata.stories (legacy)
            const directStories: any[] = (user.profiles?.stories as any[]) || [];
            const meta: any = (user.profiles as any)?.metadata || {};
            const metaStories: any[] = meta.stories || [];
            // Merge and deduplicate by id, prefer directStories
            const stories = mergeStoriesHelper(directStories, metaStories, false, now);
            const activeStories = filterActive24hStories(stories, now);
            const isConnectedUser = connectedIds.has(user.id);
            const visibleStories = activeStories.filter((s: any) => s?.audience !== 'connections' || isConnectedUser);

            if (visibleStories.length > 0) {
                const isBlurred = isPhotoPrivacyShieldEnabled(meta) && !isConnectedUser;
                const isIdVerified = approvedStoryUserIds.has(user.id) || hasMetadataIdVerification(meta);
                const isAllViewed = isBlurred
                    ? true
                    : visibleStories.every((s: any) => (Array.isArray(s.views) ? s.views : []).some((v: any) => String(v.userId || v.user_id) === String(userId)));
                const latestTs = Math.max(...visibleStories.map((s: any) => new Date(s.createdAt || 0).getTime() || 0));

                feed.push({
                    id: user.id,
                    name: user.full_name,
                    photoUrl: sanitizePhotoUrl(user.avatar_url, user.full_name || user.id),
                    isVerified: isIdVerified,
                    isIdVerified,
                    photo_privacy: meta.photo_privacy || meta.photoPrivacy || 'public',
                    isBlurred,
                    isConnected: isConnectedUser,
                    _sortUnviewed: !isAllViewed && !isBlurred ? 1 : 0,
                    _sortLatestTs: latestTs,
                    stories: redactStoriesIfBlurred(visibleStories, isBlurred)
                });
            }
        }

        feed.sort((a, b) => {
            if (b._sortUnviewed !== a._sortUnviewed) return b._sortUnviewed - a._sortUnviewed;
            if (Boolean(b.isConnected) !== Boolean(a.isConnected)) return b.isConnected ? 1 : -1;
            return (b._sortLatestTs || 0) - (a._sortLatestTs || 0);
        });

        const cleanedFeed = feed.map(({ _sortUnviewed, _sortLatestTs, ...rest }) => rest);

        res.json({ feed: cleanedFeed });
    } catch (e: any) {
        res.status(500).json({ error: 'Failed to fetch story feed', details: e.message });
    }
});

// 5a-2. GET /stories/archive (Get current user's expired stories for Story Archive & Highlights)
router.get('/archive', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const myProfile = await prisma.profiles.findUnique({ where: { user_id: userId } });
        if (!myProfile) return res.json({ archive: [] });

        const meta: any = (myProfile.metadata as any) || {};
        const directStories: any[] = (myProfile.stories as any[]) || [];
        const metaStories: any[] = Array.isArray(meta.stories) ? meta.stories : [];
        const archivedMeta: any[] = [
            ...(Array.isArray(meta.storyArchive) ? meta.storyArchive : []),
            ...(Array.isArray(meta.story_archive) ? meta.story_archive : [])
        ];

        const now = new Date();
        const combined = mergeStoriesHelper(directStories, metaStories, false, now);
        const expiredCurrent = combined.filter((s: any) => !isStory24hActive(s, now));

        const seen = new Set<string>();
        const archive: any[] = [];
        for (const item of [...archivedMeta, ...expiredCurrent, ...combined]) {
            if (!item?.id) continue;
            const key = String(item.id);
            if (seen.has(key)) continue;
            seen.add(key);
            archive.push(item);
        }

        archive.sort((a, b) => (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0));
        res.json({ archive: archive.slice(0, 30) });
    } catch (e: any) {
        res.status(500).json({ error: 'Failed to fetch story archive', details: e.message });
    }
});

// 5b. POST /stories (Upload Story)
router.post('/', authenticateToken, (req, res, next) => {
    upload.array('media', 10)(req, res, (err) => {
        if (err) {
            return res.status(400).json({ error: err.message });
        }
        next();
    });
}, async (req: any, res) => {
    let filePaths: string[] = [];
    try {
        const userId = req.user.userId;
        logDebug(`[POST /stories] User: ${userId} Requesting Upload`);

        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ error: "No media file" });
        }

        const files = req.files as Express.Multer.File[];
        filePaths = files.map(f => f.path);

        const rawIdemKey = req.headers?.['idempotency-key'] || req.body?.clientUploadId || req.body?.idempotencyKey;
        const idempotencyKey = typeof rawIdemKey === 'string' && rawIdemKey.trim()
            ? rawIdemKey.trim().slice(0, 128)
            : null;
        const audience = req.body?.audience === 'connections' ? 'connections' : 'all';
        const overlaySignature = buildOverlaySignature(req.body);
        const rawSourceHash = typeof req.body?.sourceHash === 'string' ? req.body.sourceHash.trim().toLowerCase() : '';
        const sourceHash = /^[a-f0-9]{64}$/.test(rawSourceHash) ? rawSourceHash : null;

        const preparedFiles = files.map((file) => {
            const fileBuf = fs.readFileSync(file.path);
            const contentHash = crypto.createHash('sha256').update(fileBuf).digest('hex');
            return { file, fileBuf, contentHash };
        });
        const batchHash = preparedFiles.length > 1
            ? crypto.createHash('sha256').update(preparedFiles.map(p => p.contentHash).join('|')).digest('hex')
            : null;

        const uploadOutcome = await withUserStoryLock(userId, async () => {
            const user = await prisma.users.findUnique({
                where: { id: userId },
                include: { profiles: true }
            });

            const directStories = (user?.profiles?.stories as any[]) || [];
            const existingMeta: any = (user?.profiles?.metadata as any) || {};
            const metaStories: any[] = Array.isArray(existingMeta.stories) ? existingMeta.stories : [];
            const currentStories = mergeStoriesHelper(directStories, metaStories, false);
            const existingArchive: any[] = [
                ...(Array.isArray(existingMeta.storyArchive) ? existingMeta.storyArchive : []),
                ...(Array.isArray(existingMeta.story_archive) ? existingMeta.story_archive : [])
            ];

            // AUTO-CLEANUP: Archive expired non-highlighted stories instead of losing them permanently
            const now = new Date();
            const nowMs = now.getTime();
            const validStories = filterActiveStories(currentStories, now);

            // DUPLICATE / IDEMPOTENCY GUARD:
            // 1. Exact idempotencyKey match (safe retry after network blip or rapid double-tap)
            if (idempotencyKey) {
                const matchedByKey = validStories.filter((s: any) => s && s.idempotencyKey === idempotencyKey);
                if (matchedByKey.length > 0) {
                    logDebug(`[POST /stories] Deduplicated by idempotencyKey=${idempotencyKey} for user=${userId}`);
                    return { duplicate: true, user, newStory: matchedByKey[0], createdStories: matchedByKey };
                }
            }

            // 2. Identical content hash (10m) or identical source photo hash (5m) + overlay signature
            const isWithinWindow = (s: any, windowMs: number) => {
                const ts = new Date(s?.createdAt || s?.created_at || 0).getTime();
                return Number.isFinite(ts) && (nowMs - ts) >= 0 && (nowMs - ts) < windowMs;
            };
            if (batchHash) {
                const matchedBatch = validStories.filter((s: any) =>
                    s && s.batchHash === batchHash && s.overlaySignature === overlaySignature && isWithinWindow(s, DUPLICATE_STORY_WINDOW_MS)
                );
                if (matchedBatch.length > 0) {
                    logDebug(`[POST /stories] Deduplicated batch by batchHash=${batchHash.slice(0, 12)} for user=${userId}`);
                    return { duplicate: true, user, newStory: matchedBatch[0], createdStories: matchedBatch };
                }
            } else if (preparedFiles.length === 1) {
                const targetHash = preparedFiles[0].contentHash;
                const matchedSingle = validStories.find((s: any) =>
                    s && !s.batchHash && (
                        (s.contentHash === targetHash && s.overlaySignature === overlaySignature && isWithinWindow(s, DUPLICATE_STORY_WINDOW_MS))
                        || (sourceHash && s.sourceHash === sourceHash && s.overlaySignature === overlaySignature && isWithinWindow(s, DUPLICATE_SOURCE_WINDOW_MS))
                    )
                );
                if (matchedSingle) {
                    logDebug(`[POST /stories] Deduplicated single story by content/source hash for user=${userId}`);
                    return { duplicate: true, user, newStory: matchedSingle, createdStories: [matchedSingle] };
                }
            }

            const newlyExpired = currentStories.filter((s: any) => s && s.id && !isStoryActive(s, now));
            const archiveMap = new Map<string, any>();
            for (const s of [...existingArchive, ...newlyExpired]) {
                if (s && s.id) {
                    archiveMap.set(String(s.id), {
                        id: s.id,
                        url: s.url,
                        publicId: s.publicId,
                        type: s.type,
                        createdAt: s.createdAt,
                        music: s.music,
                        audience: s.audience,
                        isHighlight: Boolean(s.isHighlight || s.is_highlight),
                        highlightTitle: s.highlightTitle,
                        views: Array.isArray(s.views) ? s.views : [],
                        likes: Array.isArray(s.likes) ? s.likes : [],
                        reactions: Array.isArray(s.reactions) ? s.reactions : []
                    });
                }
            }
            const mergedArchive = Array.from(archiveMap.values())
                .sort((a, b) => (new Date(b.createdAt || 0).getTime() || 0) - (new Date(a.createdAt || 0).getTime() || 0))
                .slice(0, 24);

            logDebug(`Starting upload to Cloudflare R2...`);

            let parsedTexts: any = undefined;
            if (req.body.texts) {
                try { parsedTexts = JSON.parse(req.body.texts); } catch (e) { console.error("Failed to parse story texts", e); }
            }
            let parsedStickers: any = undefined;
            if (req.body.stickers) {
                try { parsedStickers = JSON.parse(req.body.stickers); } catch (e) { console.error("Failed to parse story stickers", e); }
            }

            let newStory: any = null;
            const createdStories: any[] = [];
            const batchNonce = crypto.randomBytes(3).toString('hex');

            if (preparedFiles.length > 1) {
                // MULTI-IMAGE / MULTI-FILE STORY BATCH
                for (let i = 0; i < preparedFiles.length; i++) {
                    const { file, fileBuf, contentHash } = preparedFiles[i];
                    const fileType = file.mimetype.startsWith('video') ? 'video' : 'image';
                    const ext = path.extname(file.originalname || file.path) || (fileType === 'video' ? '.mp4' : '.jpg');
                    const stamp = Date.now();
                    const key = `stories/${userId}/story_${stamp}_${batchNonce}_${i}${ext}`;
                    const r2Result = await uploadBufferToR2(fileBuf, key, file.mimetype, true);
                    if (r2Result) {
                        const item: any = {
                            id: `${stamp}_${batchNonce}_${i}`,
                            url: r2Result.url,
                            publicId: r2Result.key,
                            type: fileType,
                            audience,
                            contentHash,
                            batchHash,
                            overlaySignature,
                            ...(idempotencyKey ? { idempotencyKey } : {}),
                            createdAt: new Date(stamp).toISOString(),
                            expiresAt: new Date(stamp + 24 * 60 * 60 * 1000).toISOString(),
                            views: []
                        };
                        if (req.body.music) item.music = req.body.music;
                        if (parsedTexts !== undefined) item.texts = parsedTexts;
                        if (parsedStickers !== undefined) item.stickers = parsedStickers;
                        createdStories.push(item);
                        logDebug(`R2 Story Batch Upload [${i}]: ${r2Result.url}`);
                    }
                }

                if (createdStories.length === 0) {
                    throw new Error("Failed to upload images to Cloudflare R2");
                }
                newStory = createdStories[0];
            } else {
                // SINGLE FILE UPLOAD
                const { file, fileBuf, contentHash } = preparedFiles[0];
                const type = file.mimetype.startsWith('video') ? 'video' : 'image';
                const ext = path.extname(file.originalname || file.path) || (type === 'video' ? '.mp4' : '.jpg');
                const stamp = Date.now();
                const key = `stories/${userId}/story_${stamp}_${batchNonce}${ext}`;
                const r2Result = await uploadBufferToR2(fileBuf, key, file.mimetype, true);

                if (!r2Result) {
                    throw new Error("Failed to upload story to Cloudflare R2.");
                }
                logDebug(`R2 Story Upload Success: ${r2Result.url}`);

                newStory = {
                    id: `${stamp}_${batchNonce}`,
                    url: r2Result.url,
                    publicId: r2Result.key,
                    type,
                    audience,
                    contentHash,
                    ...(sourceHash ? { sourceHash } : {}),
                    overlaySignature,
                    ...(idempotencyKey ? { idempotencyKey } : {}),
                    createdAt: new Date(stamp).toISOString(),
                    expiresAt: new Date(stamp + 24 * 60 * 60 * 1000).toISOString(),
                    views: []
                };

                if (req.body.music) newStory.music = req.body.music;
                if (parsedTexts !== undefined) newStory.texts = parsedTexts;
                if (parsedStickers !== undefined) newStory.stickers = parsedStickers;
                createdStories.push(newStory);
            }

            const finalStories = mergeStoriesHelper([...validStories, ...createdStories], [], false, now);
            const nextMeta = { ...existingMeta, storyArchive: mergedArchive };

            // Upsert Profile Stories (explicitly refresh updated_at so new 24h stories stay near top of feed)
            await prisma.profiles.upsert({
                where: { user_id: userId },
                create: {
                    user_id: userId,
                    stories: finalStories,
                    metadata: nextMeta,
                    updated_at: new Date()
                },
                update: {
                    stories: finalStories,
                    metadata: nextMeta,
                    updated_at: new Date()
                }
            });

            return { duplicate: false, user, newStory, createdStories };
        });

        const { duplicate, user, newStory, createdStories } = uploadOutcome;
        if (duplicate) {
            return res.json({ success: true, duplicate: true, story: newStory, stories: createdStories });
        }

        // Notification & Realtime push for New Story to connections
        try {
            // Find all connected users
            const connections = await prisma.interactions.findMany({
                where: {
                    OR: [
                        { from_user_id: userId },
                        { to_user_id: userId }
                    ],
                    status: 'connected'
                },
                select: {
                    from_user_id: true,
                    to_user_id: true
                }
            });

            const connectionUserIds = Array.from(new Set(connections
                .map(c => c.from_user_id === userId ? c.to_user_id : c.from_user_id)
                .filter(Boolean) as string[]));

            if (connectionUserIds.length > 0 && user) {
                const myName = user.full_name || "Someone";
                const msg = `${myName} added a new story! 📸`;
                
                // Get photo
                const meta = (user.profiles?.metadata as any) || {};
                const { sanitizePhotoUrl } = require('../utils/photoUrl');
                let rawPhotoUrl = user.avatar_url || meta.photos?.[0] || null;
                if (rawPhotoUrl && rawPhotoUrl.startsWith('data:image')) {
                    rawPhotoUrl = null;
                }
                const fromUserPhoto = rawPhotoUrl
                    ? sanitizePhotoUrl(rawPhotoUrl, myName)
                    : `https://ui-avatars.com/api/?name=${encodeURIComponent(myName)}&background=random&color=fff&size=256`;

                const { getIO } = require('../socket');
                const io = getIO();

                const { NotificationService } = await import('../services/notification');
                const pushService = NotificationService.getInstance();

                for (const connId of connectionUserIds) {
                    // Persist notification for connection
                    prisma.notifications.create({
                        data: {
                            user_id: connId,
                            type: 'story',
                            message: msg,
                            data: { fromUserId: userId, storyId: newStory.id }
                        }
                    }).then((dbNotif) => {
                        // Emit realtime notification with dbNotif.id
                        io.to(connId).emit('notification:new', {
                            id: dbNotif.id,
                            type: 'story',
                            message: msg,
                            timestamp: new Date(),
                            fromUserId: userId,
                            fromUserName: myName,
                            fromUserPhoto: fromUserPhoto,
                            storyId: newStory.id
                        });
                    }).catch(console.error);

                    // Send offline push notification to connection's device
                    pushService.sendToUser(
                        connId,
                        "New Connection Story! 📸",
                        msg,
                        { type: 'story', from: userId, screen: 'matches' }
                    ).catch((e: any) => console.warn("Push failed in story notification", e));
                }
            }
        } catch (storyNotifErr) {
            console.error("Failed to trigger story notification:", storyNotifErr);
        }

        trackFeatureActivity('stories', { userId, req, action: 'create_story', throttleMs: 10_000 }).catch(() => {});
        res.json({ success: true, duplicate: false, story: newStory, stories: createdStories });

    } catch (e: any) {
        logDebug("Story Upload Error", e);
        res.status(500).json({ error: "Upload failed", details: e.message });
    } finally {
        for (const filePath of filePaths) {
            if (filePath && fs.existsSync(filePath)) {
                try {
                    fs.unlinkSync(filePath);
                } catch (cleanupErr) {
                    console.error("Cleanup error", cleanupErr);
                }
            }
        }
    }
});

// 6. DELETE /stories/:storyId
router.delete('/:storyId', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { storyId } = req.params;

        // Fetch user profile
        const profile = await prisma.profiles.findUnique({ where: { user_id: userId } });
        if (!profile) {
            return res.status(404).json({ error: "Profile not found" });
        }

        const directStories: any[] = (profile.stories as any[]) || [];
        const metadataObj: any = (profile.metadata as any) || {};
        const metaStories: any[] = metadataObj?.stories || [];
        
        // Delete from Storage if publicId or URL exists
        const storyToDelete = [...directStories, ...metaStories].find((s: any) => String(s.id) === String(storyId));
        if (storyToDelete) {
            if (storyToDelete.publicId) {
                if (storyToDelete.publicId.startsWith('stories/') || storyToDelete.publicId.startsWith('profiles/') || storyToDelete.publicId.startsWith('chat/')) {
                    await deleteFromR2(storyToDelete.publicId).catch(e => console.error("R2 delete error", e));
                } else {
                    await deleteFromCloudinary(storyToDelete.publicId).catch(e => console.error("Cloudinary delete error", e));
                }
            } else if (storyToDelete.url) {
                if (storyToDelete.url.includes('r2.dev') || storyToDelete.url.includes('r2.cloudflarestorage.com') || storyToDelete.url.includes('/photo/r2/')) {
                    const match = storyToDelete.url.match(/stories\/[^\?#\s]+/);
                    if (match) {
                        await deleteFromR2(match[0]).catch(e => console.error("R2 delete error", e));
                    }
                } else if (storyToDelete.url.includes('supabase.co')) {
                    const oldPath = storyToDelete.url.split('stories/')[1];
                    if (oldPath) {
                        const sb = getSupabase();
                        if (sb) {
                            sb.storage.from('stories').remove([oldPath]).catch((e: any) => console.error("Storage delete error", e));
                        }
                    }
                }
            }
        }

        // Filter out deleted story using loose string comparison
        const updatedDirect = directStories.filter((s: any) => String(s.id) !== String(storyId));
        const updatedMeta = metaStories.filter((s: any) => String(s.id) !== String(storyId));

        if (metadataObj && metadataObj.stories) {
            metadataObj.stories = updatedMeta;
        }
        if (metadataObj && Array.isArray(metadataObj.storyArchive)) {
            metadataObj.storyArchive = metadataObj.storyArchive.filter((s: any) => String(s.id) !== String(storyId));
        }
        if (metadataObj && Array.isArray(metadataObj.story_archive)) {
            metadataObj.story_archive = metadataObj.story_archive.filter((s: any) => String(s.id) !== String(storyId));
        }

        await prisma.profiles.update({
            where: { user_id: userId },
            data: { 
                stories: updatedDirect,
                metadata: metadataObj
            }
        });

        res.json({ success: true, message: "Story deleted successfully" });

    } catch (e) {
        console.error("Delete Story Error", e);
        res.status(500).json({ error: "Failed to delete story" });
    }
});

// Shared gate for story interactions: checks blocks, target active status, Privacy Shield, and masks actor photo if shielded
async function resolveStoryInteractionAccess(actorId: string, targetUserId: string) {
    const block = await prisma.blocks.findFirst({
        where: {
            OR: [
                { blocker_id: actorId, blocked_id: targetUserId },
                { blocker_id: targetUserId, blocked_id: actorId }
            ]
        }
    });
    if (block) {
        return { allowed: false as const, status: 403, error: 'Cannot interact with blocked user' };
    }

    const [actor, targetUser, connected] = await Promise.all([
        prisma.users.findUnique({ where: { id: actorId }, include: { profiles: true } }),
        prisma.users.findUnique({
            where: { id: targetUserId },
            select: {
                id: true,
                is_banned: true,
                is_deactivated: true,
                deactivated_until: true,
                profiles: true
            }
        }),
        areUsersConnected(prisma, actorId, targetUserId)
    ]);

    if (!actor) return { allowed: false as const, status: 404, error: 'User not found' };
    const targetDeactivated = targetUser?.is_deactivated && (!targetUser.deactivated_until || new Date(targetUser.deactivated_until) > new Date());
    if (!targetUser || !targetUser.profiles || targetUser.is_banned || targetDeactivated) {
        return { allowed: false as const, status: 404, error: 'Target profile not found' };
    }

    if (isPhotoPrivacyShieldEnabled(targetUser.profiles.metadata) && !connected) {
        return { allowed: false as const, status: 403, error: 'Privacy Shield active: connect to interact with stories' };
    }

    const actorName = actor.full_name || 'Someone';
    const actorShielded = isNotificationPhotoBlurred(actor.profiles?.metadata, connected);
    let rawPhotoUrl = actor.avatar_url || (actor.profiles as any)?.photos?.[0] || null;
    if (rawPhotoUrl && rawPhotoUrl.startsWith('data:image')) {
        rawPhotoUrl = null;
    }
    const actorPhoto = actorShielded
        ? null
        : (rawPhotoUrl
            ? sanitizePhotoUrl(rawPhotoUrl, actorName)
            : `https://ui-avatars.com/api/?name=${encodeURIComponent(actorName)}&background=random&color=fff&size=256`);

    return {
        allowed: true as const,
        actor,
        targetProfile: targetUser.profiles,
        actorName,
        actorPhoto,
        actorShielded
    };
}

// 6.4 POST /stories/:targetUserId/:storyId/like
router.post('/:targetUserId/:storyId/like', authenticateToken, async (req: any, res) => {
    try {
        const likerId = req.user.userId;
        const { targetUserId, storyId } = req.params;
        const { liked } = req.body;

        if (likerId === targetUserId) return res.json({ success: true, ignored: true });

        const access = await resolveStoryInteractionAccess(likerId, targetUserId);
        if (!access.allowed) return res.status(access.status).json({ error: access.error });
        const { actor: liker, actorName: likerName, actorPhoto: fromUserPhoto, actorShielded } = access;

        const likeOutcome = await withUserStoryLock(targetUserId, async () => {
            const freshProfile = await prisma.profiles.findUnique({ where: { user_id: targetUserId }, select: { stories: true } });
            const stories = ((freshProfile?.stories as any[]) || (access.targetProfile.stories as any[]) || []).map(s => ({ ...s }));
            const storyIndex = stories.findIndex(s => String(s.id) === String(storyId));
            if (storyIndex === -1) return { found: false as const };

            const story = stories[storyIndex];
            let likes: any[] = Array.isArray(story.likes) ? [...story.likes] : [];
            let newlyLiked = false;
            const likedAt = new Date().toISOString();

            if (liked) {
                if (!likes.some((l: any) => l.userId === likerId)) {
                    likes.push({ userId: likerId, name: liker.full_name, photoUrl: fromUserPhoto, isBlurred: actorShielded, likedAt });
                    newlyLiked = true;
                }
            } else {
                likes = likes.filter((l: any) => l.userId !== likerId);
            }

            stories[storyIndex].likes = likes;
            await prisma.profiles.update({
                where: { user_id: targetUserId },
                data: { stories: stories as any }
            });
            return { found: true as const, newlyLiked, likedAt, likesCount: likes.length };
        });

        if (!likeOutcome.found) return res.status(404).json({ error: 'Story not found' });

        if (liked && likeOutcome.newlyLiked) {
            try {
                const msg = `${likerName} liked your story! ❤️`;
                const dbNotif = await prisma.notifications.create({
                    data: {
                        user_id: targetUserId,
                        type: 'story_like',
                        message: msg,
                        data: { fromUserId: likerId, storyId }
                    }
                });

                const { getIO } = require('../socket');
                const io = getIO();
                io.to(targetUserId).emit('notification:new', {
                    id: dbNotif.id,
                    type: 'story_like',
                    message: msg,
                    fromUserName: likerName,
                    fromUserPhoto: fromUserPhoto,
                    isBlurred: actorShielded,
                    fromUserId: likerId,
                    storyId,
                    timestamp: new Date()
                });
                io.to(targetUserId).emit('story:liked', {
                    storyId,
                    targetUserId,
                    userId: likerId,
                    name: likerName,
                    photoUrl: fromUserPhoto,
                    isBlurred: actorShielded,
                    liked: true,
                    likedAt: likeOutcome.likedAt
                });

                const { NotificationService } = require('../services/notification');
                NotificationService.getInstance().sendToUser(
                    targetUserId,
                    "New Story Like! ❤️",
                    msg,
                    { type: 'story_like', fromUserId: likerId, fromUserPhoto, isBlurred: actorShielded, storyId }
                ).catch((e: any) => console.warn("Push failed for story like alert", e));
            } catch (notifErr) {
                console.error("Failed to notify story owner of like:", notifErr);
            }
        } else if (!liked) {
            try {
                const { getIO } = require('../socket');
                getIO().to(targetUserId).emit('story:liked', {
                    storyId,
                    targetUserId,
                    userId: likerId,
                    liked: false
                });
            } catch (_) {}
        }

        res.json({ success: true, likes: likeOutcome.likesCount });
    } catch (e: any) {
        res.status(500).json({ error: 'Failed to track like', details: e.message });
    }
});

// 6.5 POST /stories/:targetUserId/:storyId/view
router.post('/:targetUserId/:storyId/view', authenticateToken, async (req: any, res) => {
    try {
        const viewerId = req.user.userId;
        const { targetUserId, storyId } = req.params;

        // Skip tracking if the user is viewing their own story
        if (viewerId === targetUserId) {
            return res.json({ success: true, ignored: true });
        }

        const access = await resolveStoryInteractionAccess(viewerId, targetUserId);
        if (!access.allowed) return res.status(access.status).json({ error: access.error });
        const { targetProfile, actorName: viewerName, actorPhoto: fromUserPhoto, actorShielded } = access;

        const stories = (targetProfile.stories as any[]) || [];
        const storyIndex = stories.findIndex(s => s.id === storyId);

        if (storyIndex === -1) {
            return res.status(404).json({ error: "Story not found" });
        }

        const story = stories[storyIndex];
        let views = story.views || [];

        const existingIdx = views.findIndex((v: any) => v.userId === viewerId || v.user_id === viewerId);

        if (existingIdx !== -1) {
            views[existingIdx].viewedAt = new Date().toISOString();
            views[existingIdx].photoUrl = fromUserPhoto;
            views[existingIdx].isBlurred = actorShielded;
        } else {
            views.push({
                userId: viewerId,
                name: viewerName,
                photoUrl: fromUserPhoto,
                isBlurred: actorShielded,
                viewedAt: new Date().toISOString()
            });
        }

        stories[storyIndex].views = views;

        // Update in DB
        await prisma.profiles.update({
            where: { user_id: targetUserId },
            data: { stories }
        });

        // Emit quiet real-time story:viewed event for live Viewers list (without noisy view bell/push notifications)
        try {
            const { getIO } = require('../socket');
            const io = getIO();
            io.to(targetUserId).emit('story:viewed', {
                storyId,
                targetUserId,
                viewerId,
                viewerName,
                viewerPhoto: fromUserPhoto,
                isBlurred: actorShielded,
                viewedAt: new Date().toISOString()
            });
        } catch (socketErr) {
            console.error("Failed to emit story view event:", socketErr);
        }

        trackFeatureActivity('stories', { userId: viewerId, req, action: 'view_story', throttleMs: 60_000 }).catch(() => {});
        res.json({ success: true });
    } catch (e) {
        console.error("Track Story View Error", e);
        res.status(500).json({ error: "Failed to track view" });
    }
});

// 6.6 POST /stories/:targetUserId/:storyId/react (Story Quick Reactions)
router.post('/:targetUserId/:storyId/react', authenticateToken, async (req: any, res) => {
    try {
        const reactorId = req.user.userId;
        const { targetUserId, storyId } = req.params;
        const { emoji } = req.body;

        if (!emoji) return res.status(400).json({ error: 'Emoji is required' });
        if (reactorId === targetUserId) return res.json({ success: true, ignored: true });

        const access = await resolveStoryInteractionAccess(reactorId, targetUserId);
        if (!access.allowed) return res.status(access.status).json({ error: access.error });
        const { actor: reactor, targetProfile, actorName: reactorName, actorPhoto: fromUserPhoto, actorShielded } = access;

        const stories = (targetProfile.stories as any[]) || [];
        const storyIndex = stories.findIndex(s => s.id === storyId);
        if (storyIndex === -1) return res.status(404).json({ error: 'Story not found' });

        const story = stories[storyIndex];
        let reactions: any[] = story.reactions || [];

        // Remove existing reaction from this user if present, then push new one
        const reactedAt = new Date().toISOString();
        reactions = reactions.filter((r: any) => r.userId !== reactorId);
        reactions.push({
            userId: reactorId,
            name: reactor.full_name,
            photoUrl: fromUserPhoto,
            isBlurred: actorShielded,
            emoji,
            reactedAt
        });

        stories[storyIndex].reactions = reactions;

        await prisma.profiles.update({
            where: { user_id: targetUserId },
            data: { stories: stories as any }
        });

        // Trigger real-time notification to the story owner
        try {
            const msg = `${reactorName} reacted ${emoji} to your story!`;

            const dbNotif = await prisma.notifications.create({
                data: {
                    user_id: targetUserId,
                    type: 'story_reaction',
                    message: msg,
                    data: { fromUserId: reactorId, storyId, emoji }
                }
            });

            const { getIO } = require('../socket');
            const io = getIO();
            io.to(targetUserId).emit('notification:new', {
                id: dbNotif.id,
                type: 'story_reaction',
                message: msg,
                fromUserName: reactorName,
                fromUserPhoto: fromUserPhoto,
                isBlurred: actorShielded,
                fromUserId: reactorId,
                storyId,
                emoji,
                timestamp: new Date()
            });
            io.to(targetUserId).emit('story:reacted', {
                storyId,
                targetUserId,
                userId: reactorId,
                name: reactorName,
                photoUrl: fromUserPhoto,
                isBlurred: actorShielded,
                emoji,
                reactedAt
            });

            const { NotificationService } = require('../services/notification');
            NotificationService.getInstance().sendToUser(
                targetUserId,
                "Story Reaction! ✨",
                msg,
                { type: 'story_reaction', fromUserId: reactorId, fromUserPhoto, isBlurred: actorShielded, storyId, emoji }
            ).catch((e: any) => console.warn("Push failed for story reaction alert", e));
        } catch (notifErr) {
            console.error("Failed to notify story owner of reaction:", notifErr);
        }

        res.json({ success: true, reactions: reactions.length });
    } catch (e: any) {
        res.status(500).json({ error: 'Failed to record story reaction', details: e.message });
    }
});

// 6.6b POST /stories/:targetUserId/:storyId/sticker-response (Interactive Question Box & Emoji Slider Responses)
router.post('/:targetUserId/:storyId/sticker-response', authenticateToken, async (req: any, res) => {
    try {
        const responderId = req.user.userId;
        const { targetUserId, storyId } = req.params;
        const { stickerId, stickerType, value } = req.body || {};

        if (value === undefined || value === null || String(value).trim() === '') {
            return res.status(400).json({ error: 'Response value is required' });
        }
        if (responderId === targetUserId) return res.json({ success: true, ignored: true });

        const access = await resolveStoryInteractionAccess(responderId, targetUserId);
        if (!access.allowed) return res.status(access.status).json({ error: access.error });
        const { targetProfile, actorName: responderName, actorPhoto: fromUserPhoto, actorShielded } = access;

        const stories = (targetProfile.stories as any[]) || [];
        const storyIndex = stories.findIndex(s => String(s.id) === String(storyId));
        if (storyIndex === -1) return res.status(404).json({ error: 'Story not found' });

        const safeValue = sanitizeContent(String(value).trim().slice(0, 200));
        const respondedAt = new Date().toISOString();
        let responses: any[] = Array.isArray(stories[storyIndex].stickerResponses) ? stories[storyIndex].stickerResponses : [];

        // Allow 1 latest vote per slider, multiple answers for question boxes
        if (stickerType === 'slider') {
            responses = responses.filter((r: any) => !(r.userId === responderId && String(r.stickerId) === String(stickerId)));
        }
        const entry = {
            id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            stickerId: stickerId ? String(stickerId) : 'default',
            stickerType: stickerType || 'question',
            value: safeValue,
            userId: responderId,
            name: responderName,
            photoUrl: fromUserPhoto,
            isBlurred: actorShielded,
            respondedAt
        };
        responses.push(entry);
        stories[storyIndex].stickerResponses = responses;

        await prisma.profiles.update({
            where: { user_id: targetUserId },
            data: { stories: stories as any }
        });

        try {
            const msg = stickerType === 'slider'
                ? `${responderName} reacted on your story slider (${safeValue}%)!`
                : `${responderName} answered your story prompt: "${safeValue.slice(0, 40)}"`;
            const dbNotif = await prisma.notifications.create({
                data: {
                    user_id: targetUserId,
                    type: 'story_reaction',
                    message: msg,
                    data: { fromUserId: responderId, storyId }
                }
            });
            const { getIO } = require('../socket');
            const io = getIO();
            io.to(targetUserId).emit('notification:new', {
                id: dbNotif.id,
                type: 'story_reaction',
                message: msg,
                fromUserName: responderName,
                fromUserPhoto: fromUserPhoto,
                isBlurred: actorShielded,
                fromUserId: responderId,
                storyId,
                timestamp: new Date()
            });
            io.to(targetUserId).emit('story:sticker_response', { storyId, response: entry });
        } catch (err) {
            console.warn('Story sticker response notify error:', err);
        }

        res.json({ success: true, response: entry });
    } catch (e: any) {
        res.status(500).json({ error: 'Failed to submit sticker response', details: e.message });
    }
});

// 6.7 POST /stories/:storyId/highlight (Toggle Story Highlight status & optional custom title; supports archive stories)
router.post('/:storyId/highlight', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { storyId } = req.params;
        const customTitle = typeof req.body?.title === 'string' && req.body.title.trim()
            ? req.body.title.trim().slice(0, 32)
            : undefined;

        const myProfile = await prisma.profiles.findUnique({ where: { user_id: userId } });
        if (!myProfile) return res.status(404).json({ error: 'Profile not found' });

        const directStories = (myProfile.stories as any[]) || [];
        const metadataObj: any = (myProfile.metadata as any) || {};
        const metaStories: any[] = metadataObj?.stories || [];
        const archiveStories: any[] = [
            ...(Array.isArray(metadataObj?.storyArchive) ? metadataObj.storyArchive : []),
            ...(Array.isArray(metadataObj?.story_archive) ? metadataObj.story_archive : [])
        ];
        
        const allStories = mergeStoriesHelper(directStories, metaStories);
        let storyToToggle = allStories.find(s => String(s.id) === String(storyId));
        let fromArchive = false;

        if (!storyToToggle) {
            storyToToggle = archiveStories.find(s => String(s.id) === String(storyId));
            fromArchive = Boolean(storyToToggle);
        }
        
        if (!storyToToggle) {
            return res.status(404).json({ error: 'Story not found' });
        }

        const newStatus = customTitle ? true : !Boolean(storyToToggle.isHighlight);
        const resolvedTitle = newStatus ? (customTitle || storyToToggle.highlightTitle) : undefined;
        
        let updatedStories = allStories.map((s: any) => 
            String(s.id) === String(storyId) ? { ...s, isHighlight: newStatus, ...(resolvedTitle ? { highlightTitle: resolvedTitle } : {}) } : s
        );

        if (fromArchive && newStatus) {
            updatedStories.push({
                ...storyToToggle,
                isHighlight: true,
                ...(resolvedTitle ? { highlightTitle: resolvedTitle } : {})
            });
        }

        if (metadataObj) {
            metadataObj.stories = updatedStories;
            if (Array.isArray(metadataObj.storyArchive)) {
                metadataObj.storyArchive = metadataObj.storyArchive.map((s: any) =>
                    String(s.id) === String(storyId)
                        ? { ...s, isHighlight: newStatus, ...(resolvedTitle ? { highlightTitle: resolvedTitle } : {}) }
                        : s
                );
            }
        }

        await prisma.profiles.update({
            where: { user_id: userId },
            data: { 
                stories: updatedStories,
                metadata: metadataObj
            }
        });

        try { require('./matches').matchCache.clear(); } catch(e) {}

        res.json({ success: true, isHighlight: newStatus, highlightTitle: resolvedTitle || null });
    } catch (e: any) {
        console.error("Highlight Error:", e);
        res.status(500).json({ error: 'Failed to toggle story highlight', details: e.message });
    }
});

    return router;
}
