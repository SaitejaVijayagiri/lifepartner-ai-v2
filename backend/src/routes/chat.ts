import express from 'express';
import path from 'path';
import fs from 'fs';
import { analyzeMessageSafety } from '../utils/contentFilter';
import { getIO } from '../socket';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { trackGrowthEvent } from '../services/growthAnalytics';
import { trackFeatureActivity } from '../services/featureAnalytics';
import multer from 'multer';
import { isR2Configured, uploadBufferToR2 } from '../services/r2Storage';
import { getRedisClient, isRedisReady } from '../services/redisClient';

const ALLOWED_CHAT_MEDIA_MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/jfif': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/heic': '.heic',
    'image/heif': '.heif',
    'image/avif': '.avif',
    'video/mp4': '.mp4',
    'video/webm': '.webm',
    'video/quicktime': '.mov',
    'audio/webm': '.webm',
    'audio/mpeg': '.mp3',
    'audio/mp4': '.m4a',
    'audio/ogg': '.ogg',
    'audio/wav': '.wav',
    'application/pdf': '.pdf',
};

const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 20 * 1024 * 1024 }, // 20MB limit
    fileFilter: (_req, file, cb) => {
        const mime = (file.mimetype || '').toLowerCase();
        if (!ALLOWED_CHAT_MEDIA_MIME_TO_EXT[mime]) {
            return cb(new Error('Unsupported file type. Allowed: images, video, audio, or PDF.'));
        }
        cb(null, true);
    },
});

const router = express.Router();

// Bounded in-memory idempotency cache for retried inline notification replies & offline sync
// (zero-migration deduplication across a 10-minute retry window).
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 5000;
const recentIdempotencyReplies = new Map<string, { message: any; expiresAt: number }>();

function getIdempotencyKey(req: any, senderId: string, connectionId: string): string | null {
    const raw = req.body?.clientMessageId || req.body?.idempotencyKey || req.headers?.['idempotency-key'];
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (trimmed.length < 8 || trimmed.length > 128) return null;
    return `${senderId}:${connectionId}:${trimmed}`;
}

async function getIdempotencyEntry(key: string): Promise<any | null> {
    const cached = recentIdempotencyReplies.get(key);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.message;
    }
    if (isRedisReady()) {
        try {
            const raw = await getRedisClient()!.get(`lp:chat_idem:${key}`);
            if (raw) return JSON.parse(raw);
        } catch (_) {}
    }
    return null;
}

function setIdempotencyEntry(key: string, message: any) {
    const now = Date.now();
    if (recentIdempotencyReplies.size >= IDEMPOTENCY_MAX_ENTRIES) {
        for (const [k, v] of recentIdempotencyReplies) {
            if (v.expiresAt <= now) recentIdempotencyReplies.delete(k);
        }
        if (recentIdempotencyReplies.size >= IDEMPOTENCY_MAX_ENTRIES) {
            const firstKey = recentIdempotencyReplies.keys().next().value;
            if (firstKey) recentIdempotencyReplies.delete(firstKey);
        }
    }
    recentIdempotencyReplies.set(key, { message, expiresAt: now + IDEMPOTENCY_TTL_MS });
    if (isRedisReady()) {
        getRedisClient()!
            .set(`lp:chat_idem:${key}`, JSON.stringify(message), 'EX', Math.floor(IDEMPOTENCY_TTL_MS / 1000))
            .catch(() => {});
    }
}

/**
 * Strip internal disappearance and legacy reply-tag prefixes from stored message content.
 */
function stripInternalMessagePrefix(rawContent: string | null | undefined): {
    text: string;
    replyToId: string | null;
    isDisappearing: boolean;
} {
    let text = rawContent || "";
    const isDisappearing = Boolean(text.startsWith('[INCOGNITO]') || text.startsWith('[DISAPPEARING]'));
    if (text.startsWith('[INCOGNITO]')) {
        text = text.substring('[INCOGNITO]'.length);
    } else if (text.startsWith('[DISAPPEARING]')) {
        text = text.substring('[DISAPPEARING]'.length);
    }

    let replyToId: string | null = null;
    if (text) {
        const replyMatch = text.match(/^\[REPLY:([a-zA-Z0-9-]+)\](.*)$/is);
        if (replyMatch) {
            replyToId = replyMatch[1];
            text = replyMatch[2];
        }
    }

    return { text, replyToId, isDisappearing };
}

// SECURITY: /fix-db is a dev-only database patch route — disabled in production to prevent unauthorized DDL execution
router.get('/fix-db', (req, res, next) => {
    if (process.env.NODE_ENV === 'production') {
        return res.status(403).json({ error: 'Database patch routes are disabled in production' });
    }
    next();
}, async (req, res) => {
    try {
        await prisma.$executeRawUnsafe(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_liked BOOLEAN DEFAULT false;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS reactions JSON DEFAULT '{}';`);
        await prisma.$executeRawUnsafe(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS cleared_by JSON DEFAULT '[]';`);
        await prisma.$executeRawUnsafe(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS reply_to_id UUID;`);
        await prisma.$executeRawUnsafe(`ALTER TABLE messages ADD COLUMN IF NOT EXISTS is_incognito BOOLEAN DEFAULT false;`);
        
        // New columns for Direct Messages
        await prisma.$executeRawUnsafe(`ALTER TABLE users ADD COLUMN IF NOT EXISTS free_direct_messages INT DEFAULT 3;`);
        
        // New table for Lounge Messages
        await prisma.$executeRawUnsafe(`
            CREATE TABLE IF NOT EXISTS lounge_messages (
                id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                text TEXT NOT NULL,
                created_at TIMESTAMP(6) DEFAULT now()
            );
        `);
        
        res.json({ success: true, message: "Database schema patched successfully" });
    } catch (e: any) {
        console.error("DB Patch Error", e);
        res.status(500).json({ error: e.message });
    }
});

// GET Chat History
router.get('/:connectionId/history', authenticateToken, async (req: any, res) => {
    const { connectionId } = req.params;
    const userId = req.user.userId;

    try {
        const block = await prisma.blocks.findFirst({
            where: {
                OR: [
                    { blocker_id: userId, blocked_id: connectionId },
                    { blocker_id: connectionId, blocked_id: userId }
                ]
            }
        });
        if (block) {
            return res.status(403).json({ error: "Cannot view chat history with a blocked user." });
        }
        let messages: any[] = [];
        const beforeRaw = typeof req.query.before === 'string' ? req.query.before.trim() : '';
        const beforeDate = beforeRaw ? new Date(beforeRaw) : null;
        const hasValidBefore = Boolean(beforeDate && !isNaN(beforeDate.getTime()));
        const messageWhere = {
            OR: [
                { sender_id: userId, receiver_id: connectionId },
                { sender_id: connectionId, receiver_id: userId }
            ],
            ...(hasValidBefore ? { created_at: { lt: beforeDate! } } : {})
        };
        try {
            // Try with is_liked (works after DB migration)
            messages = await prisma.messages.findMany({
                where: messageWhere,
                orderBy: { created_at: 'desc' },
                take: 100,
                select: {
                    id: true,
                    sender_id: true,
                    receiver_id: true,
                    content: true,
                    created_at: true,
                    delivery_status: true,
                    is_liked: true,
                    reactions: true,
                    cleared_by: true,
                    reply_to_id: true
                }
            } as any);
        } catch (dbErr: any) {
            // Fallback: column may not exist yet in DB — query without is_liked
            console.warn("is_liked column not found, falling back:", dbErr?.message);
            messages = await (prisma.messages as any).findMany({
                where: messageWhere,
                orderBy: { created_at: 'desc' },
                take: 100,
                select: {
                    id: true,
                    sender_id: true,
                    receiver_id: true,
                    content: true,
                    created_at: true,
                    delivery_status: true,
                    cleared_by: true,
                    reactions: true,
                    reply_to_id: true
                }
            });
        }

        const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
        const now = Date.now();

        // Format for frontend and restore chronological order, filtering out cleared & expired disappearing messages (>24h)
        const formattedHistory = messages
            .filter((row: any) => {
                const clearedBy = Array.isArray(row.cleared_by) ? row.cleared_by : [];
                if (clearedBy.includes(userId)) return false;

                const isDisappearing = Boolean(row.is_incognito || (row.content && (row.content.startsWith('[INCOGNITO]') || row.content.startsWith('[DISAPPEARING]'))));
                if (isDisappearing) {
                    const messageDate = row.created_at ? new Date(row.created_at).getTime() : now;
                    const messageAge = now - messageDate;
                    if (messageAge >= TWENTY_FOUR_HOURS_MS) {
                        return false; // Disappeared after 24 hours
                    }
                }
                return true;
            })
            .reverse()
            .map((row: any) => {
                const stripped = stripInternalMessagePrefix(row.content);
                const text = stripped.text;
                const replyToId = row.reply_to_id || stripped.replyToId || null;
                const isDisappearing = Boolean(row.is_incognito || stripped.isDisappearing);

                const createdAtMs = row.created_at ? new Date(row.created_at).getTime() : Date.now();
                const expiresAt = isDisappearing ? (createdAtMs + TWENTY_FOUR_HOURS_MS) : undefined;

                return {
                    id: row.id,
                    text: text,
                    senderId: row.sender_id,
                    timestamp: row.created_at,
                    status: row.delivery_status,
                    is_liked: row.is_liked ?? false,
                    reactions: row.reactions ?? {},
                    replyToId: replyToId,
                    isIncognito: isDisappearing,
                    isDisappearing: isDisappearing,
                    expiresAt: expiresAt
                };
            });

        // Resolve quote previews, fetching any quoted messages older than the 100-message window
        const previewById = new Map<string, { id: string; text: string; senderId: string }>();
        for (const item of formattedHistory) {
            previewById.set(item.id, { id: item.id, text: item.text, senderId: item.senderId });
        }

        const missingReplyIds = Array.from(new Set(
            formattedHistory
                .map((m: any) => m.replyToId)
                .filter((id: string | null): id is string => Boolean(id && !previewById.has(id)))
        ));

        if (missingReplyIds.length > 0) {
            try {
                const quotedRows = await (prisma.messages as any).findMany({
                    where: {
                        id: { in: missingReplyIds },
                        OR: [
                            { sender_id: userId, receiver_id: connectionId },
                            { sender_id: connectionId, receiver_id: userId }
                        ]
                    },
                    select: { id: true, sender_id: true, content: true }
                });
                for (const row of quotedRows || []) {
                    const stripped = stripInternalMessagePrefix(row.content);
                    previewById.set(row.id, {
                        id: row.id,
                        text: stripped.text,
                        senderId: row.sender_id
                    });
                }
            } catch (_) {
                // Non-critical fallback when older reply target cannot be loaded
            }
        }

        const history = formattedHistory.map((item: any) =>
            item.replyToId
                ? { ...item, replyToPreview: previewById.get(item.replyToId) || null }
                : item
        );

        res.json(history);
    } catch (e: any) {
        console.error("History Error", e);
        res.status(500).json({ error: "Failed to load chat history" });
    }
});

// SEND Message
router.post('/:connectionId/send', authenticateToken, async (req: any, res) => {
    const { connectionId } = req.params; // receiverId
    const { text, replyToId, isIncognito, isDisappearing } = req.body;
    const senderId = req.user.userId;

    if (!text) {
        return res.status(400).json({ error: "Missing text" });
    }

    // Check if sender has premium status (allows sharing contacts)
    let isPremium = false;
    try {
        const sender = await prisma.users.findUnique({
            where: { id: senderId },
            select: { is_premium: true }
        });
        isPremium = Boolean(sender?.is_premium);
    } catch (e) {
        // Fallback default
    }

    const safetyCheck = analyzeMessageSafety(text, { isPremium });
    const cleanText = safetyCheck.sanitized;
    const shouldDisappear = Boolean(isIncognito || isDisappearing);
    const dbContent = shouldDisappear ? `[DISAPPEARING]${cleanText}` : cleanText;
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    if (safetyCheck.isFlagged) {
        trackGrowthEvent('safety_shield_triggered', {
            userId: senderId,
            metadata: { targetUserId: connectionId, reasons: safetyCheck.reasons }
        }).catch(() => {});

        const reportsModel = (prisma as any)?.reports;
        if (reportsModel && typeof reportsModel.create === 'function') {
            reportsModel.create({
                data: {
                    reporter_id: null,
                    reported_id: senderId,
                    reason: `Automated Safety Shield: ${safetyCheck.reasons.join(', ')}`,
                    details: `Blocked/flagged message toward user ${connectionId}. Excerpt: ${String(text).slice(0, 200)}`
                }
            }).then((report: any) => {
                try {
                    const io = getIO();
                    io.to('admins').emit('admin:newReport', {
                        id: report?.id,
                        reason: report?.reason,
                        reporterId: 'SYSTEM_SAFETY_SHIELD',
                        created_at: new Date()
                    });
                } catch {}
            }).catch(() => {});
        }

        return res.status(400).json({
            error: 'Message blocked by AI Safety Shield: harassment or suspicious financial solicitation is not permitted.',
            reasons: safetyCheck.reasons
        });
    }

    try {
        // SECURITY FIX: Check block status FIRST before creating any message.
        const block = await prisma.blocks.findFirst({
            where: {
                OR: [
                    { blocker_id: senderId, blocked_id: connectionId },
                    { blocker_id: connectionId, blocked_id: senderId }
                ]
            }
        });

        if (block) {
            return res.status(403).json({ error: "You cannot message this user." });
        }

        // Enforce connection or direct-invite consent when interactions model is available
        let existingConnBefore: { id: string; status: string | null; from_user_id: string | null } | null = null;
        if ((prisma as any).interactions && typeof (prisma as any).interactions.findFirst === 'function') {
            existingConnBefore = await prisma.interactions.findFirst({
                where: {
                    OR: [
                        { from_user_id: senderId, to_user_id: connectionId },
                        { from_user_id: connectionId, to_user_id: senderId }
                    ],
                    status: { in: ['accepted', 'connected', 'direct_pending'] }
                },
                select: { id: true, status: true, from_user_id: true }
            });

            if (!existingConnBefore) {
                const priorPartnerMsg = await prisma.messages.findFirst({
                    where: { sender_id: connectionId, receiver_id: senderId },
                    select: { id: true }
                });
                if (!priorPartnerMsg) {
                    return res.status(403).json({
                        error: "Please send a connection request or Direct Message invite before messaging this member."
                    });
                }
            }
        }

        // IDEMPOTENCY: Deduplicate retried inline replies / offline flushes by clientMessageId or Idempotency-Key (local + Redis cluster)
        const idempotencyCacheKey = getIdempotencyKey(req, senderId, connectionId);
        if (idempotencyCacheKey) {
            const cachedMessage = await getIdempotencyEntry(idempotencyCacheKey);
            if (cachedMessage) {
                console.warn(`[Chat Send] Deduplicated idempotent retry for ${senderId} -> ${connectionId}`);
                return res.json({ success: true, deduplicated: true, message: cachedMessage });
            }
        }

        // DEBOUNCE / IDEMPOTENCY: Prevent rapid duplicate messages (especially multi-sent videos or accidental double clicks)
        const recentDuplicate = await prisma.messages.findFirst({
            where: {
                sender_id: senderId,
                receiver_id: connectionId,
                content: dbContent,
                created_at: {
                    gte: new Date(Date.now() - 2500) // 2.5s window
                }
            },
            orderBy: { created_at: 'desc' }
        });

        if (recentDuplicate) {
            console.warn(`[Chat Send] Debounced duplicate message from ${senderId} to ${connectionId}`);
            return res.json({
                success: true,
                message: {
                    id: recentDuplicate.id,
                    text: cleanText,
                    senderId,
                    timestamp: recentDuplicate.created_at,
                    status: "sent",
                    replyToId: replyToId || null,
                    isIncognito: shouldDisappear,
                    isDisappearing: shouldDisappear,
                    expiresAt: shouldDisappear ? ((recentDuplicate.created_at ? new Date(recentDuplicate.created_at).getTime() : Date.now()) + TWENTY_FOUR_HOURS_MS) : undefined
                }
            });
        }

        let finalContent = dbContent;
        let newMessageRecord;
        try {
            newMessageRecord = await (prisma.messages as any).create({
                data: {
                    sender_id: senderId,
                    receiver_id: connectionId,
                    content: dbContent,
                    delivery_status: "sent",
                    reply_to_id: replyToId || null
                }
            });
        } catch (dbErr) {
            console.warn("reply_to_id might not exist, falling back to legacy create");
            if (replyToId) {
                finalContent = `[REPLY:${replyToId}]${dbContent}`;
            }
            newMessageRecord = await prisma.messages.create({
                data: {
                    sender_id: senderId,
                    receiver_id: connectionId,
                    content: finalContent,
                    delivery_status: "sent"
                },
                select: {
                    id: true,
                    sender_id: true,
                    receiver_id: true,
                    content: true,
                    created_at: true,
                    delivery_status: true
                }
            });
        }

        
        // Ingest growth tracking asynchronously (sample count checks cleanly)
        (async () => {
            try {
                trackGrowthEvent('user_active', { userId: senderId }).catch(() => {});
                const [priorMessage, connectionPriorMessage, myPriorReply] = await Promise.all([
                    prisma.messages.findFirst({ where: { sender_id: senderId }, select: { id: true } }),
                    prisma.messages.findFirst({ where: { sender_id: connectionId, receiver_id: senderId }, select: { id: true } }),
                    prisma.messages.findFirst({ where: { sender_id: senderId, receiver_id: connectionId, id: { not: newMessageRecord.id } }, select: { id: true } })
                ]);
                if (!priorMessage || priorMessage.id === newMessageRecord.id) {
                    trackGrowthEvent('first_message_sent', { userId: senderId }).catch(() => {});
                }
                if (connectionPriorMessage && !myPriorReply) {
                    trackGrowthEvent('first_reply_received', { userId: connectionId }).catch(() => {});
                }
            } catch (_) {}
        })();

        // Resolve quote preview once so both Socket broadcast and HTTP response carry it
        let replyToPreview: { id: string; text: string; senderId: string } | null = null;
        if (replyToId) {
            try {
                const originalMsg = await (prisma.messages as any).findUnique({
                    where: { id: replyToId },
                    select: { content: true, sender_id: true, receiver_id: true }
                });
                const belongsToConversation = originalMsg && (
                    (originalMsg.sender_id === senderId && originalMsg.receiver_id === connectionId) ||
                    (originalMsg.sender_id === connectionId && originalMsg.receiver_id === senderId)
                );
                if (belongsToConversation) {
                    replyToPreview = {
                        id: replyToId,
                        text: stripInternalMessagePrefix(originalMsg.content).text,
                        senderId: originalMsg.sender_id
                    };
                }
            } catch (err) { /* reply preview is non-critical */ }
        }

        const newMessage = {
            id: newMessageRecord.id,
            text: cleanText,
            senderId,
            timestamp: newMessageRecord.created_at,
            status: "sent",
            replyToId: replyToId || null,
            ...(replyToPreview ? { replyToPreview } : {}),
            isIncognito: shouldDisappear,
            isDisappearing: shouldDisappear,
            expiresAt: shouldDisappear ? ((newMessageRecord.created_at ? new Date(newMessageRecord.created_at).getTime() : Date.now()) + TWENTY_FOUR_HOURS_MS) : undefined
        };

        // Mutual unlock: if the recipient replies to a direct_pending DM invite, promote it to connected
        const isEstablishedConn = Boolean(existingConnBefore && (existingConnBefore.status === 'accepted' || existingConnBefore.status === 'connected'));
        if (existingConnBefore && existingConnBefore.status === 'direct_pending' && existingConnBefore.from_user_id === connectionId) {
            try {
                await prisma.interactions.update({
                    where: { id: existingConnBefore.id },
                    data: { status: 'connected', created_at: new Date() }
                });
                try {
                    const { invalidateUserMatchCache } = require('./matches');
                    invalidateUserMatchCache(senderId);
                    invalidateUserMatchCache(connectionId);
                } catch {}
            } catch {}
        }

        // Pre-fetch sender profile once for both Socket.io broadcast and Push notification
        const senderProfile = await prisma.users.findUnique({
            where: { id: senderId },
            select: { full_name: true, avatar_url: true, profiles: { select: { metadata: true } } }
        });
        const { sanitizePhotoUrl, isNotificationPhotoBlurred } = require('../utils/photoUrl');
        const senderShielded = isNotificationPhotoBlurred(senderProfile?.profiles?.metadata, isEstablishedConn);
        const senderPhotoUrl = senderShielded
            ? null
            : sanitizePhotoUrl(senderProfile?.avatar_url ?? null, senderProfile?.full_name || 'User');
        const senderFullName = senderProfile?.full_name || 'Someone';
        const senderFirstName = senderFullName.split(' ')[0] || "Someone";

        // Broadcast via Socket.IO (include sender details for in-app toast)
        try {
            const { getIO } = require('../socket');
            const io = getIO();

            io.to(connectionId).emit("receiveMessage", {
                ...newMessage,
                senderName: senderFullName,
                senderPhoto: senderPhotoUrl,
                replyToPreview
            });
        } catch (socketError) {
            console.error("Socket broadcast failed", socketError);
        }

        // Send Push Notification for chat message (suppressed ONLY if recipient is actively viewing this specific chat)
        try {
            const { isUserActiveInChatAsync, isUserActiveInChat } = require('../socket');
            const targetReceiver = newMessageRecord?.receiver_id || connectionId;
            const checkActive = isUserActiveInChatAsync || isUserActiveInChat;
            const isViewing = (await checkActive(targetReceiver, senderId)) || (await checkActive(connectionId, senderId));

            if (isViewing) {
                console.log(`[Chat Push Suppressed] Recipient ${targetReceiver} is actively viewing this chat with ${senderId}. Skipping push notification.`);
            } else {
                const { NotificationService } = require('../services/notification');
                
                const pushBody = shouldDisappear
                    ? '⏳ Sent a disappearing message (24h)'
                    : cleanText.startsWith('[IMAGE]')
                    ? '📷 Sent a photo'
                    : cleanText.startsWith('[VIDEO]')
                    ? '🎥 Sent a video'
                    : cleanText.startsWith('[AUDIO]')
                    ? '🎤 Sent a voice message'
                    : cleanText.startsWith('[STICKER]')
                    ? '🎭 Sent a sticker'
                    : cleanText.startsWith('[STORY_REPLY:')
                    ? (() => {
                        const endIdx = cleanText.indexOf(']');
                        const reply = endIdx !== -1 ? cleanText.substring(endIdx + 1).trim() : '';
                        return reply ? `📸 Story reply: "${reply}"` : '📸 Replied to your story';
                      })()
                    : cleanText.startsWith('[MUSIC_SHARE:')
                    ? (() => {
                        try {
                            let raw = cleanText.replace(/^\[MUSIC_SHARE:/, '');
                            if (raw.endsWith(']')) raw = raw.slice(0, -1);
                            let parsed: any = null;
                            try {
                                parsed = JSON.parse(decodeURIComponent(raw));
                            } catch {
                                parsed = JSON.parse(raw);
                            }
                            const t = parsed?.title;
                            const a = parsed?.artist;
                            if (t && a) return `🎵 Shared a song: "${t}" by ${a}`;
                            if (t) return `🎵 Shared a song: "${t}"`;
                            return '🎵 Shared a music track';
                        } catch {
                            return '🎵 Shared a music track';
                        }
                      })()
                    : cleanText.length > 180 ? cleanText.substring(0, 180) + '...' : cleanText;

                await NotificationService.getInstance().sendToUser(
                    connectionId,
                    `${senderFirstName}`,
                    pushBody,
                    { 
                        url: `/dashboard?tab=connections&chatId=${senderId}&name=${encodeURIComponent(senderFirstName)}${senderPhotoUrl ? `&photo=${encodeURIComponent(senderPhotoUrl)}` : ''}`,
                        messageId: newMessageRecord.id,
                        senderId: senderId,
                        connId: senderId,
                        senderName: senderFirstName,
                        senderPhoto: senderPhotoUrl,
                        isBlurred: senderShielded,
                        title: senderFirstName,
                        body: pushBody,
                        type: 'message',
                        timestamp: Date.now()
                    }
                );
            }
        } catch (pushErr) {
            console.error("Chat Push Notification Error", pushErr);
        }

        const chatMsgAction = shouldDisappear
            ? 'disappearing_message'
            : cleanText.startsWith('[MUSIC_SHARE:')
                ? 'music_share'
                : cleanText.startsWith('[AUDIO]')
                    ? 'voice_note'
                    : cleanText.startsWith('[IMAGE]')
                        ? 'photo_message'
                        : cleanText.startsWith('[VIDEO]')
                            ? 'video_message'
                            : cleanText.startsWith('[STICKER]')
                                ? 'sticker_message'
                                : 'text_message';
        trackFeatureActivity('chat_messaging', { userId: senderId, req, action: chatMsgAction, throttleMs: 15_000 }).catch(() => {});
        if (cleanText.startsWith('[MUSIC_SHARE:')) {
            trackFeatureActivity('vibe_music', { userId: senderId, req, action: 'share_track_chat', throttleMs: 30_000 }).catch(() => {});
        }
        if (idempotencyCacheKey) {
            setIdempotencyEntry(idempotencyCacheKey, newMessage);
        }
        res.json({ success: true, message: newMessage });

    } catch (e) {
        console.error("Send Message Error", e);
        res.status(500).json({ error: "Failed to send message" });
    }
});

// REACT TO A MESSAGE (emoji reactions)
router.post('/:messageId/react', authenticateToken, async (req: any, res) => {
    const { messageId } = req.params;
    const { emoji } = req.body; // e.g. '❤️', '😂', '😮', '👍'
    const userId = req.user.userId;

    if (!emoji) return res.status(400).json({ error: 'Emoji required' });

    try {
        const msg: any = await (prisma.messages as any).findUnique({
            where: { id: messageId },
            select: { id: true, sender_id: true, receiver_id: true, reactions: true }
        });
        if (!msg) return res.status(404).json({ error: 'Message not found' });
        if (msg.sender_id !== userId && msg.receiver_id !== userId) {
            return res.status(403).json({ error: 'Not a participant in this conversation' });
        }

        const reactions: Record<string, string> = (msg.reactions as any) || {};

        // Toggle: if user already reacted with same emoji, remove it; otherwise set new emoji
        if (reactions[userId] === emoji) {
            delete reactions[userId];
        } else {
            reactions[userId] = emoji;
        }

        try {
            await (prisma.messages as any).update({
                where: { id: messageId },
                data: { reactions, is_liked: Object.keys(reactions).length > 0 },
                select: { id: true, reactions: true, is_liked: true }
            });
        } catch (dbErr) {
            console.warn("is_liked column might not exist, falling back to legacy react update");
            await (prisma.messages as any).update({
                where: { id: messageId },
                data: { reactions },
                select: { id: true, reactions: true }
            });
        }

        // Fetch reactor's name & privacy metadata for socket/push
        const reactor = await prisma.users.findUnique({
            where: { id: userId },
            select: { full_name: true, avatar_url: true, profiles: { select: { metadata: true } } }
        });

        // Emit real-time update to both sender and receiver
        try {
            const { getIO } = require('../socket');
            const io = getIO();
            const payload = { messageId, reactions, reactorId: userId, reactorName: reactor?.full_name };
            const other = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
            io.to(other!).emit('messageReaction', payload);
            io.to(userId).emit('messageReaction', payload);
        } catch (socketErr) {
            // Non-fatal
        }

        // Send Push Notification if recipient is offline
        try {
            const recipientId = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
            const { isUserActiveInChatAsync, isUserActiveInChat } = require('../socket');
            const checkActive = isUserActiveInChatAsync || isUserActiveInChat;
            const isViewing = await checkActive(recipientId, userId);
            const hasReacted = reactions[userId] === emoji;
            
            if (recipientId && recipientId !== userId && hasReacted && !isViewing) {
                const reactorName = reactor?.full_name?.split(' ')[0] || "Someone";
                const { NotificationService } = require('../services/notification');
                const { sanitizePhotoUrl, areUsersConnected, isNotificationPhotoBlurred } = require('../utils/photoUrl');
                const connected = await areUsersConnected(prisma, userId, recipientId);
                const isShielded = isNotificationPhotoBlurred(reactor?.profiles?.metadata, connected);
                const senderPhoto = isShielded ? null : sanitizePhotoUrl(reactor?.avatar_url ?? null, reactor?.full_name || 'User');
                
                await NotificationService.getInstance().sendToUser(
                    recipientId,
                    `${reactorName}`,
                    `Reacted to your message: ${emoji}`,
                    {
                        url: `/dashboard?tab=connections&chatId=${userId}&name=${encodeURIComponent(reactorName)}${senderPhoto ? `&photo=${encodeURIComponent(senderPhoto)}` : ''}`,
                        messageId: messageId,
                        senderId: userId,
                        connId: userId,
                        senderName: reactor?.full_name || 'Someone',
                        senderPhoto,
                        isBlurred: isShielded,
                        type: 'match' // Open connection chat
                    }
                );
            }
        } catch (pushErr) {
            console.error("Reaction Push Notification Error", pushErr);
        }

        res.json({ success: true, reactions });
    } catch (e) {
        console.error('React Error', e);
        res.status(500).json({ error: 'Failed to react' });
    }
});

// LIKE A MESSAGE (kept for backward compat with Android native)
router.post('/:messageId/like', authenticateToken, async (req: any, res) => {
    const { messageId } = req.params;
    const userId = req.user.userId;

    try {
        const msg: any = await (prisma.messages as any).findUnique({
            where: { id: messageId },
            select: { id: true, sender_id: true, receiver_id: true, reactions: true }
        });
        if (!msg) return res.status(404).json({ error: 'Message not found' });
        if (msg.sender_id !== userId && msg.receiver_id !== userId) {
            return res.status(403).json({ error: 'Not a participant in this conversation' });
        }

        const reactions: Record<string, string> = (msg.reactions as any) || {};
        const isLiked = reactions[userId] === '❤️';

        if (isLiked) {
            delete reactions[userId];
        } else {
            reactions[userId] = '❤️';
        }

        try {
            await (prisma.messages as any).update({
                where: { id: messageId },
                data: { reactions, is_liked: Object.keys(reactions).length > 0 },
                select: { id: true, reactions: true, is_liked: true }
            });
        } catch (dbErr) {
            console.warn("is_liked column might not exist, falling back to legacy like update");
            await (prisma.messages as any).update({
                where: { id: messageId },
                data: { reactions },
                select: { id: true, reactions: true }
            });
        }

        try {
            const { getIO } = require('../socket');
            const io = getIO();
            const other = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
            io.to(other!).emit('messageReaction', { messageId, reactions, reactorId: userId });
        } catch (_) {}

        // Send Push Notification if recipient is offline
        try {
            const recipientId = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
            const { isUserActiveInChatAsync, isUserActiveInChat } = require('../socket');
            const checkActive = isUserActiveInChatAsync || isUserActiveInChat;
            const isViewing = await checkActive(recipientId, userId);
            
            if (recipientId && recipientId !== userId && !isLiked && !isViewing) {
                const reactor = await prisma.users.findUnique({
                    where: { id: userId },
                    select: { full_name: true, avatar_url: true, profiles: { select: { metadata: true } } }
                });
                const reactorName = reactor?.full_name?.split(' ')[0] || "Someone";
                const { NotificationService } = require('../services/notification');
                const { sanitizePhotoUrl, areUsersConnected, isNotificationPhotoBlurred } = require('../utils/photoUrl');
                const connected = await areUsersConnected(prisma, userId, recipientId);
                const isShielded = isNotificationPhotoBlurred(reactor?.profiles?.metadata, connected);
                const senderPhoto = isShielded ? null : sanitizePhotoUrl(reactor?.avatar_url ?? null, reactor?.full_name || 'User');
                
                await NotificationService.getInstance().sendToUser(
                    recipientId,
                    `${reactorName}`,
                    `Liked your message ❤️`,
                    {
                        url: `/dashboard?tab=connections&chatId=${userId}&name=${encodeURIComponent(reactorName)}${senderPhoto ? `&photo=${encodeURIComponent(senderPhoto)}` : ''}`,
                        messageId: messageId,
                        senderId: userId,
                        connId: userId,
                        senderName: reactor?.full_name || 'Someone',
                        senderPhoto,
                        isBlurred: isShielded,
                        type: 'match' // Open connection chat
                    }
                );
            }
        } catch (pushErr) {
            console.error("Like Push Notification Error", pushErr);
        }

        res.json({ success: true, is_liked: !isLiked, reactions });
    } catch (e) {
        console.error('Like Error', e);
        res.status(500).json({ error: 'Failed to like' });
    }
});

// DELETE MESSAGE (For Me / For Everyone)
router.delete('/:messageId', authenticateToken, async (req: any, res) => {
    const { messageId } = req.params;
    const mode = req.query.mode || req.body?.mode || 'me'; // Accept via query param to bypass proxy body-stripping
    const userId = req.user.userId;

    try {
        const msg: any = await prisma.messages.findUnique({
            where: { id: messageId },
            select: { id: true, sender_id: true, receiver_id: true, cleared_by: true }
        });
        if (!msg) return res.status(404).json({ error: 'Message not found' });

        // Ensure current user is a participant of this conversation
        if (msg.sender_id !== userId && msg.receiver_id !== userId) {
            return res.status(403).json({ error: 'You are not a participant in this conversation' });
        }

        let clearedBy = (msg.cleared_by as any[]) || [];

        if (mode === 'everyone') {
            // Only the sender can delete for everyone
            if (msg.sender_id !== userId) {
                return res.status(403).json({ error: 'Only the sender can delete for everyone' });
            }
            // Add both users to cleared_by
            if (!clearedBy.includes(msg.sender_id)) clearedBy.push(msg.sender_id);
            if (!clearedBy.includes(msg.receiver_id)) clearedBy.push(msg.receiver_id);
        } else {
            // Delete for me
            if (!clearedBy.includes(userId)) clearedBy.push(userId);
        }

        await (prisma.messages as any).update({
            where: { id: messageId },
            data: { cleared_by: clearedBy },
            select: { id: true, cleared_by: true }
        });

        // Broadcast deletion event to partner ONLY when deleted for everyone
        if (mode === 'everyone') {
            try {
                const { getIO } = require('../socket');
                const io = getIO();
                const other = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
                io.to(other!).emit('messageDeleted', { messageId, mode, deletedBy: userId });
            } catch (_) {}
        }

        res.json({ success: true, message: 'Message deleted' });
    } catch (e) {
        console.error('Delete Message Error', e);
        res.status(500).json({ error: 'Failed to delete message' });
    }
});

// MARK AS READ
router.post('/:connectionId/read', authenticateToken, async (req: any, res) => {
    const { connectionId } = req.params;
    const userId = req.user.userId;

    try {
        await prisma.messages.updateMany({
            where: {
                sender_id: connectionId,
                receiver_id: userId,
                NOT: { delivery_status: "read" }
            },
            data: { delivery_status: "read" }
        });

        // Notify the original sender that their messages were read
        try {
            const { getIO } = require('../socket');
            const io = getIO();
            io.to(connectionId).emit("updateMessageStatus", {
                readerMode: userId,
                status: "read"
            });
        } catch (socketError) {
            console.error("Socket broadcast failed", socketError);
        }

        res.json({ success: true });
    } catch (e) {
        console.error("Mark Read Error", e);
        res.status(500).json({ error: "Failed" });
    }
});

// DELETE Chat History (Soft Delete)
router.delete('/:connectionId/history', authenticateToken, async (req: any, res) => {
    const { connectionId } = req.params;
    const mode = req.query.mode || req.body?.mode || 'me';
    const userId = req.user.userId;

    try {
        if (typeof (prisma as any).$executeRaw === 'function') {
            if (mode === 'everyone') {
                await prisma.$executeRaw`
                    UPDATE messages
                    SET cleared_by = CASE
                        WHEN sender_id = ${userId}::uuid THEN (
                            SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::jsonb)::json
                            FROM jsonb_array_elements_text(
                                COALESCE(cleared_by::jsonb, '[]'::jsonb) || jsonb_build_array(${userId}, ${connectionId})
                            ) AS elem
                        )
                        ELSE (
                            SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::jsonb)::json
                            FROM jsonb_array_elements_text(
                                COALESCE(cleared_by::jsonb, '[]'::jsonb) || jsonb_build_array(${userId})
                            ) AS elem
                        )
                    END
                    WHERE (sender_id = ${userId}::uuid AND receiver_id = ${connectionId}::uuid)
                       OR (sender_id = ${connectionId}::uuid AND receiver_id = ${userId}::uuid)
                `;
            } else {
                await prisma.$executeRaw`
                    UPDATE messages
                    SET cleared_by = (
                        SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::jsonb)::json
                        FROM jsonb_array_elements_text(
                            COALESCE(cleared_by::jsonb, '[]'::jsonb) || jsonb_build_array(${userId})
                        ) AS elem
                    )
                    WHERE ((sender_id = ${userId}::uuid AND receiver_id = ${connectionId}::uuid)
                        OR (sender_id = ${connectionId}::uuid AND receiver_id = ${userId}::uuid))
                      AND NOT COALESCE(cleared_by::jsonb, '[]'::jsonb) @> jsonb_build_array(${userId})
                `;
            }
        } else {
            // Mock/test fallback when $executeRaw is mocked out
            const msgs = await prisma.messages.findMany({
                where: {
                    OR: [
                        { sender_id: userId, receiver_id: connectionId },
                        { sender_id: connectionId, receiver_id: userId }
                    ]
                },
                take: 500,
                select: { id: true, sender_id: true, cleared_by: true }
            });
            await Promise.all(msgs.map(async (msg) => {
                const clearedBy: string[] = Array.isArray((msg as any).cleared_by) ? [...(msg as any).cleared_by] : [];
                let updated = false;
                if (!clearedBy.includes(userId)) {
                    clearedBy.push(userId);
                    updated = true;
                }
                if (mode === 'everyone' && msg.sender_id === userId && !clearedBy.includes(connectionId)) {
                    clearedBy.push(connectionId);
                    updated = true;
                }
                if (updated) {
                    return (prisma.messages as any).update({
                        where: { id: msg.id },
                        data: { cleared_by: clearedBy },
                        select: { id: true, cleared_by: true }
                    });
                }
            }));
        }

        if (mode === 'everyone') {
            try {
                const { getIO } = require('../socket');
                const io = getIO();
                io.to(connectionId).emit('chatCleared', { clearedBy: userId, mode: 'everyone' });
            } catch (_) {}
        }

        res.json({ success: true, message: "Chat cleared successfully" });
    } catch (e) {
        console.error("Clear Chat Error", e);
        res.status(500).json({ error: "Failed to clear chat" });
    }
});

const handleChatUploadMiddleware = (req: any, res: any, next: any) => {
    memoryUpload.single('file')(req, res, (err: any) => {
        if (!err) return next();
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(413).json({ error: 'File too large. Maximum allowed size is 20MB.' });
        }
        return res.status(400).json({ error: err.message || 'Invalid file upload' });
    });
};

router.post('/upload-media', authenticateToken, handleChatUploadMiddleware, async (req: any, res) => {
    const file = req.file;
    const userId = req.user?.userId || 'unknown';

    if (!file) {
        return res.status(400).json({ error: "No file uploaded" });
    }

    const mime = (file.mimetype || '').toLowerCase();
    const safeExt = ALLOWED_CHAT_MEDIA_MIME_TO_EXT[mime];
    if (!safeExt) {
        return res.status(400).json({ error: "Unsupported file type" });
    }

    try {
        // 1. Primary Storage: Cloudflare R2 (private object with signed download URL)
        if (isR2Configured()) {
            const key = `chat/${userId}/${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`;
            const r2Upload = await uploadBufferToR2(file.buffer, key, mime, false);
            if (r2Upload?.url) {
                return res.json({
                    success: true,
                    url: r2Upload.url,
                    key: r2Upload.key,
                    mimetype: mime
                });
            }
        }

        // 2. Resilient Fallback: Local Disk Storage served via static route with validated extension
        // NOTE: Local disk on Cloud Run is ephemeral; log loudly so R2 failures are immediately visible.
        console.error(`[ChatUpload] Falling back to ephemeral local disk for user ${userId} (R2 configured: ${isR2Configured()})`);
        const chatUploadsDir = path.join(process.cwd(), 'uploads', 'chat');
        if (!fs.existsSync(chatUploadsDir)) {
            fs.mkdirSync(chatUploadsDir, { recursive: true });
        }
        const safeName = `${Date.now()}-${Math.round(Math.random() * 1e6)}${safeExt}`;
        const filePath = path.join(chatUploadsDir, safeName);
        fs.writeFileSync(filePath, file.buffer);

        const relativeUrl = `/uploads/chat/${safeName}`;
        return res.json({
            success: true,
            url: relativeUrl,
            mimetype: mime
        });
    } catch (e: any) {
        console.error("Media Upload Error", e);
        res.status(500).json({ error: "Failed to process media" });
    }
});

// DELETE /messages/lounge/:messageId - Delete own message in Community Lounge
router.delete('/lounge/:messageId', authenticateToken, async (req: any, res) => {
    const { messageId } = req.params;
    const userId = req.user.userId;

    try {
        const msg = await prisma.lounge_messages.findUnique({
            where: { id: messageId }
        });

        if (!msg) {
            return res.status(404).json({ error: "Message not found" });
        }

        // Strictly only the sender can delete their own message
        if (msg.sender_id !== userId) {
            return res.status(403).json({ error: "You can only delete your own messages" });
        }

        await prisma.lounge_messages.delete({
            where: { id: messageId }
        });

        // Broadcast deletion to lounge room via socket
        try {
            const { getIO } = require('../socket');
            const io = getIO();
            io.to('verified_lounge').emit('community_message_deleted', { messageId });
        } catch (_) {}

        res.json({ success: true, message: "Lounge message deleted" });
    } catch (e: any) {
        console.error("Delete lounge message error", e);
        res.status(500).json({ error: "Failed to delete message" });
    }
});

export default router;
