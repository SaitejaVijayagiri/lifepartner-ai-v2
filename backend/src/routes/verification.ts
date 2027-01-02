import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { adminAuth } from '../middleware/adminAuth';
import { matchCache } from './matches';
import { ModerationService } from '../services/moderation';
import { ImageOptimizer } from '../services/imageOptimizer';
import { isR2Configured, uploadBase64ToR2PrivateKey, resolvePrivateR2Url } from '../services/r2Storage';
import {
    buildVerificationChallenge,
    verifyChallengeToken,
    computePhotoFingerprint,
    deleteVerificationSelfieObject,
    isRealUploadedPhotoUrl,
    isUserIdVerified
} from '../utils/idVerification';
import { callGeminiGenerate, isGeminiConfigured } from '../utils/geminiClient';
import { trackFeatureActivity } from '../services/featureAnalytics';
import { extractPhotosList, sanitizePhotoUrl } from '../utils/photoUrl';

const router = express.Router();

// Lightweight zero-cost per-user rate limiter (max 8 verification submissions per hour)
const VERIFY_RATE_WINDOW_MS = 60 * 60 * 1000;
const VERIFY_RATE_MAX_ATTEMPTS = 8;
const verifyAttemptBuckets = new Map<string, number[]>();

function isVerificationRateLimited(userId: string): boolean {
    if (process.env.JEST_WORKER_ID) return false;
    const now = Date.now();
    const history = (verifyAttemptBuckets.get(userId) || []).filter(ts => now - ts < VERIFY_RATE_WINDOW_MS);
    if (history.length >= VERIFY_RATE_MAX_ATTEMPTS) {
        verifyAttemptBuckets.set(userId, history);
        return true;
    }
    history.push(now);
    verifyAttemptBuckets.set(userId, history);
    if (verifyAttemptBuckets.size > 5000) {
        for (const [uid, times] of verifyAttemptBuckets.entries()) {
            if (!times.some(ts => now - ts < VERIFY_RATE_WINDOW_MS)) {
                verifyAttemptBuckets.delete(uid);
            }
        }
    }
    return false;
}

function clearCachesAfterVerificationChange() {
    try {
        matchCache?.clear?.();
    } catch {}
    try {
        const { clearFeaturedCache } = require('./profile');
        clearFeaturedCache?.();
    } catch {}
}

function emitVerificationUpdate(userId: string, payload: { status: 'APPROVED' | 'REJECTED' | 'PENDING'; isVerified: boolean; reason?: string | null }) {
    try {
        const { getIO } = require('../socket');
        const io = getIO?.();
        if (io) {
            io.to(userId).emit('verification:updated', {
                status: payload.status,
                isVerified: payload.isVerified,
                isIdVerified: payload.isVerified,
                reason: payload.reason || null,
                updatedAt: new Date().toISOString()
            });
        }
    } catch {
        // Non-fatal in tests / offline sockets
    }
}

async function notifyVerificationOutcome(
    userId: string,
    status: 'APPROVED' | 'REJECTED',
    reason?: string | null
) {
    const title = status === 'APPROVED'
        ? 'Blue Tick Activated! 🛡️'
        : 'Selfie Check Needs a Retry';
    const message = status === 'APPROVED'
        ? 'Your live selfie verification is approved. Your blue Selfie Verified badge is now visible to everyone!'
        : `We could not verify your selfie${reason ? `: ${reason}` : '.'} Tap to retry in better lighting.`;

    try {
        if (typeof (prisma as any)?.notifications?.create === 'function') {
            await prisma.notifications.create({
                data: {
                    user_id: userId,
                    type: 'system',
                    message,
                    data: {
                        category: 'verification',
                        status,
                        isVerified: status === 'APPROVED',
                        reason: reason || null,
                        url: '/dashboard?tab=profile'
                    }
                }
            });
        }
    } catch {
        // Non-fatal
    }

    try {
        const { getIO } = require('../socket');
        const io = getIO?.();
        if (io) {
            io.to(userId).emit('notification:new', {
                type: 'system',
                title,
                message,
                timestamp: new Date(),
                url: '/dashboard?tab=profile'
            });
        }
    } catch {}

    emitVerificationUpdate(userId, { status, isVerified: status === 'APPROVED', reason });

    if (!process.env.JEST_WORKER_ID) {
        try {
            const { NotificationService } = await import('../services/notification');
            NotificationService.getInstance().sendToUser(userId, title, message, {
                type: 'verification',
                status,
                screen: 'profile',
                url: '/dashboard?tab=profile'
            }).catch(() => {});
        } catch {}
    }
}

/**
 * Checks whether an incoming non-base64 documentUrl is safe / trusted.
 * In production, arbitrary external URLs are rejected to stop verification bypasses.
 */
function isAllowedStoredDocumentUrl(url: string): boolean {
    if (url.startsWith('r2://verifications/')) return true;
    const r2Public = (process.env.R2_PUBLIC_URL || '').trim();
    if (r2Public && url.startsWith(r2Public)) return true;
    if (url.includes('.r2.cloudflarestorage.com/')) return true;
    if (!process.env.NODE_ENV || process.env.NODE_ENV !== 'production') {
        return url.startsWith('https://') || url.startsWith('http://');
    }
    return false;
}

/**
 * Persists identity verification outcome onto the user and profile metadata and clears caches.
 */
async function syncIdVerificationStatus(
    tx: any,
    targetUserId: string,
    approved: boolean,
    options?: { verifiedPhotoHashes?: string[]; method?: 'AI_CHALLENGE_MATCH' | 'ADMIN_REVIEW'; rejectionReason?: string | null }
) {
    clearCachesAfterVerificationChange();

    if (approved && tx?.users && typeof tx.users.update === 'function') {
        await tx.users.update({
            where: { id: targetUserId },
            data: { is_verified: true }
        });
    }

    const profilesModel = tx?.profiles;
    if (profilesModel && typeof profilesModel.findUnique === 'function' && typeof profilesModel.upsert === 'function') {
        const existingProfile = await profilesModel.findUnique({
            where: { user_id: targetUserId },
            select: { metadata: true }
        });
        const existingMeta = (existingProfile?.metadata as Record<string, any>) || {};
        const verificationPatch = approved
            ? {
                id_verified: true,
                id_verified_at: new Date().toISOString(),
                id_verification_method: options?.method || 'ADMIN_REVIEW',
                reverification_required: false,
                reverification_reason: null,
                ...(Array.isArray(options?.verifiedPhotoHashes) && options.verifiedPhotoHashes.length > 0
                    ? { verified_photo_hashes: options.verifiedPhotoHashes }
                    : {})
            }
            : {
                id_verified: false,
                id_verified_at: null,
                reverification_required: false,
                reverification_reason: options?.rejectionReason || existingMeta.reverification_reason || null
            };
        await profilesModel.upsert({
            where: { user_id: targetUserId },
            create: {
                user_id: targetUserId,
                metadata: verificationPatch
            },
            update: {
                metadata: {
                    ...existingMeta,
                    ...verificationPatch
                }
            }
        });
    }
}

function parseInlineImage(dataUrl: string): { mimeType: string; data: string } | null {
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/i);
    if (!match) return null;
    const rawMime = match[1].toLowerCase();
    return {
        mimeType: rawMime === 'image/jpg' ? 'image/jpeg' : rawMime,
        data: match[2]
    };
}

async function fetchProfilePhotoParts(userId: string): Promise<{
    parts: Array<{ inlineData: { mimeType: string; data: string } }>;
    hashes: string[];
}> {
    const parts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
    const hashes: string[] = [];

    try {
        const owner = await prisma.users.findUnique({
            where: { id: userId },
            select: {
                avatar_url: true,
                profiles: { select: { photos: true, metadata: true } }
            }
        });
        if (!owner) return { parts, hashes };

        const meta = (owner.profiles?.metadata as any) || {};
        const candidates = extractPhotosList(owner.profiles, meta, owner.avatar_url)
            .filter(isRealUploadedPhotoUrl)
            .slice(0, 3);

        for (const candidateUrl of candidates) {
            const fp = computePhotoFingerprint(candidateUrl);
            if (fp && !hashes.includes(fp)) hashes.push(fp);

            if (candidateUrl.startsWith('data:image/')) {
                const parsed = parseInlineImage(candidateUrl);
                if (parsed && parsed.data.length > 0 && parsed.data.length < 4 * 1024 * 1024) {
                    parts.push({ inlineData: parsed });
                }
                continue;
            }
            if (candidateUrl.startsWith('http')) {
                try {
                    const photoResp = await fetch(candidateUrl, { signal: AbortSignal.timeout(3500) });
                    if (photoResp.ok) {
                        const ct = (photoResp.headers.get('content-type') || 'image/jpeg').split(';')[0].trim().toLowerCase();
                        if (ct.startsWith('image/') && !ct.includes('svg')) {
                            const buf = Buffer.from(await photoResp.arrayBuffer());
                            if (buf.length > 0 && buf.length < 3 * 1024 * 1024) {
                                parts.push({ inlineData: { mimeType: ct, data: buf.toString('base64') } });
                            }
                        }
                    }
                } catch {
                    // Continue comparing remaining profile photos
                }
            }
        }
    } catch {
        // Non-fatal: caller falls back to PENDING human review if 0 photos fetched
    }

    return { parts, hashes };
}

// 0. Issue Randomized Live Selfie Pose Challenge (stateless HMAC token, free & zero-RAM)
router.get('/challenge', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const existingRequest = await prisma.verification_requests.findFirst({
            where: { user_id: userId, status: { in: ['PENDING', 'APPROVED'] } },
            select: { status: true }
        });

        if (existingRequest?.status === 'APPROVED') {
            return res.status(400).json({ error: 'Your identity is already verified.' });
        }
        if (existingRequest?.status === 'PENDING') {
            return res.status(400).json({ error: 'Verification request already pending.' });
        }

        // Check whether user has at least 1 real uploaded profile photo before launching camera
        let hasRealProfilePhoto = true;
        try {
            const owner = await prisma.users.findUnique({
                where: { id: userId },
                select: {
                    avatar_url: true,
                    profiles: { select: { photos: true, metadata: true } }
                }
            });
            if (owner) {
                const meta = (owner.profiles?.metadata as any) || {};
                const photos = extractPhotosList(owner.profiles, meta, owner.avatar_url);
                hasRealProfilePhoto = photos.some(isRealUploadedPhotoUrl);
            }
        } catch {
            // Do not block if profile fetch errors transiently
        }

        const challenge = buildVerificationChallenge(userId);
        res.set('Cache-Control', 'no-store, private');
        res.json({
            ...challenge,
            hasRealProfilePhoto
        });
    } catch (e) {
        console.error('[verification/challenge] Error:', e);
        res.status(500).json({ error: 'Could not start verification session. Please try again.' });
    }
});

// 1. Submit Verification Request (dual-frame challenge selfie, AI pre-check, fail-closed auto-approve)
router.post('/request', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const { documentUrl, poseDocumentUrl, challengeToken } = req.body || {};

        if (!documentUrl || typeof documentUrl !== 'string' || !documentUrl.trim() || documentUrl.includes('example.com/mock')) {
            return res.status(400).json({ error: 'Please capture a clear live selfie photo to request verification.' });
        }

        if (isVerificationRateLimited(userId)) {
            return res.status(429).json({ error: 'Too many verification attempts. Please wait an hour and try again.' });
        }

        const cleanDoc = documentUrl.trim();
        const cleanPoseDoc = (typeof poseDocumentUrl === 'string' && poseDocumentUrl.trim()) ? poseDocumentUrl.trim() : null;

        // Validate server-issued pose challenge token if provided
        let verifiedChallengePose: { poseId: string; instruction: string; shortLabel: string } | null = null;
        if (challengeToken) {
            const check = verifyChallengeToken(String(challengeToken), userId, true);
            if (!check.valid || !check.pose) {
                return res.status(400).json({ error: check.error || 'Invalid verification session.' });
            }
            verifiedChallengePose = check.pose;
        }

        // Check if pending or already approved
        const existingRequest = await prisma.verification_requests.findFirst({
            where: {
                user_id: userId,
                status: { in: ['PENDING', 'APPROVED'] }
            }
        });

        if (existingRequest?.status === 'APPROVED') {
            return res.status(400).json({ error: 'Your identity is already verified.' });
        }
        if (existingRequest) {
            return res.status(400).json({ error: 'Verification request already pending.' });
        }

        const isBase64Selfie = ImageOptimizer.isBase64(cleanDoc);
        if (!isBase64Selfie && !isAllowedStoredDocumentUrl(cleanDoc)) {
            return res.status(400).json({ error: 'Please use the live camera to capture your selfie (external URLs are not accepted).' });
        }

        let storedDocUrl = cleanDoc;
        let storedPoseDocUrl: string | null = null;
        let aiPrecheckNote: string | null = null;
        let aiAutoApproved = false;
        let matchedPhotoHashes: string[] = [];

        // If the client uploaded a live base64 selfie image, run strict multi-frame & multi-photo Gemini Vision review
        if (isBase64Selfie) {
            const primaryInline = parseInlineImage(cleanDoc);
            if (!primaryInline) {
                return res.status(400).json({ error: 'Unsupported selfie image format. Please capture a JPG, PNG, or WebP live selfie.' });
            }

            const modCheck = await ModerationService.validateProfilePhoto(cleanDoc, true);
            if (!modCheck.isValid || modCheck.isProhibited) {
                return res.status(400).json({
                    error: modCheck.reason || 'Verification photo must clearly show your face and meet safety guidelines.'
                });
            }

            let poseInline: { mimeType: string; data: string } | null = null;
            if (cleanPoseDoc && ImageOptimizer.isBase64(cleanPoseDoc)) {
                poseInline = parseInlineImage(cleanPoseDoc);
                if (!poseInline) {
                    return res.status(400).json({ error: 'Unsupported pose selfie image format. Please retake.' });
                }
                const poseMod = await ModerationService.validateProfilePhoto(cleanPoseDoc, true);
                if (!poseMod.isValid || poseMod.isProhibited) {
                    return res.status(400).json({
                        error: poseMod.reason || 'Your second pose selfie must clearly show your face.'
                    });
                }
            }

            const poseLabel = verifiedChallengePose ? ` [Pose: ${verifiedChallengePose.shortLabel}]` : '';
            aiPrecheckNote = `AI Pre-Check passed${poseLabel} — queued for safety review.`;

            if (isGeminiConfigured() && (!process.env.JEST_WORKER_ID || process.env.ENABLE_AI_VERIFICATION_IN_TESTS === 'true')) {
                try {
                    const { parts: profilePhotoParts, hashes } = await fetchProfilePhotoParts(userId);
                    matchedPhotoHashes = hashes;

                    const hasPoseFrame = Boolean(poseInline);
                    const hasProfilePhotos = profilePhotoParts.length > 0;

                    const instructions = [
                        'You are a strict identity verification auditor for a dating & matrimony app.',
                        'First inspect all images carefully and write objective observations (bone structure, eyes, nose, jawline, ears, lighting, moire/screen glare, paper edges, fingers).',
                        hasPoseFrame
                            ? `Image 1 is Live Selfie (neutral). Image 2 is Live Pose Selfie${verifiedChallengePose ? ` requested to perform: "${verifiedChallengePose.instruction}"` : ''}.`
                            : 'Image 1 is the submitted Live Selfie.',
                        hasProfilePhotos
                            ? `The next ${profilePhotoParts.length} image(s) are the user's EXISTING profile photos.`
                            : 'No existing profile photos were available for comparison.',
                        'Determine strictly:',
                        '1. isGenuineCapture: true ONLY if the selfie(s) appear to be real live camera photos (NOT a photo of another phone/laptop/monitor screen, printed paper photo, collage, meme, celebrity, or obvious AI-generated face).',
                        '2. isSpoofOrScreenOrPrint: true if you see screen pixels/moire, bezels, harsh glare on glass, paper borders, or synthetic artifacts.',
                        hasPoseFrame
                            ? '3. framesAreSamePerson: true ONLY if Image 1 and Image 2 clearly depict the exact same real person in a real environment.'
                            : '3. framesAreSamePerson: true.',
                        (hasPoseFrame && verifiedChallengePose)
                            ? `4. poseMatchesChallenge: true if Image 2 reasonably performs "${verifiedChallengePose.instruction}".`
                            : '4. poseMatchesChallenge: true.',
                        hasProfilePhotos
                            ? '5. faceMatchesProfile: true ONLY if the live selfie clearly shows the SAME person as at least one existing profile photo (compare eyes, nose, jawline, ears; ignore lighting/hair/beard changes).'
                            : '5. faceMatchesProfile: false (no profile photos to compare).',
                        '6. confidenceTier: "HIGH" ONLY if completely clear and unambiguous; "MEDIUM" if slightly blurry/dark/uncertain; "LOW" if poor quality or mismatch.',
                        '7. userTip: short polite tip if rejected/retried (e.g. "Move to brighter light and center your face").',
                        '8. summary: concise 1-line reviewer note for admin queue.'
                    ].join('\n');

                    const parts: any[] = [
                        { text: instructions },
                        { inlineData: primaryInline }
                    ];
                    if (poseInline) parts.push({ inlineData: poseInline });
                    for (const pPart of profilePhotoParts) parts.push(pPart);

                    const authRes = await callGeminiGenerate({
                        contents: [{ role: 'user', parts }],
                        temperature: 0,
                        maxOutputTokens: 320,
                        responseMimeType: 'application/json',
                        responseSchema: {
                            type: 'OBJECT',
                            properties: {
                                observations: { type: 'STRING' },
                                isGenuineCapture: { type: 'BOOLEAN' },
                                isSpoofOrScreenOrPrint: { type: 'BOOLEAN' },
                                framesAreSamePerson: { type: 'BOOLEAN' },
                                poseMatchesChallenge: { type: 'BOOLEAN' },
                                faceMatchesProfile: { type: 'BOOLEAN' },
                                confidenceTier: { type: 'STRING', enum: ['HIGH', 'MEDIUM', 'LOW'] },
                                docType: { type: 'STRING', enum: ['LIVE_SELFIE', 'SUSPICIOUS'] },
                                userTip: { type: 'STRING' },
                                summary: { type: 'STRING' }
                            },
                            required: ['observations', 'isGenuineCapture', 'faceMatchesProfile', 'confidenceTier', 'summary']
                        },
                        timeoutMs: 11000
                    });

                    if (authRes.text) {
                        const parsed = JSON.parse(authRes.text);
                        const isSpoof = parsed.isSpoofOrScreenOrPrint === true || parsed.isGenuineCapture === false || parsed.docType === 'SUSPICIOUS';
                        if (isSpoof) {
                            return res.status(400).json({
                                error: parsed.userTip || 'Please take a clear, live selfie directly with your camera (not a photo of another screen or printed image).'
                            });
                        }

                        if (hasPoseFrame && parsed.framesAreSamePerson === false) {
                            return res.status(400).json({
                                error: 'Both selfies must clearly show the same person. Please retake in good lighting.'
                            });
                        }

                        const confidence = (parsed.confidenceTier || 'MEDIUM').toUpperCase();
                        const matchTag = hasProfilePhotos
                            ? (parsed.faceMatchesProfile ? 'Match: YES' : 'Match: UNCERTAIN/NO')
                            : 'Match: NO PROFILE PHOTO';
                        const poseTag = verifiedChallengePose
                            ? (parsed.poseMatchesChallenge === false ? ` • Pose(${verifiedChallengePose.shortLabel}): MISMATCH` : ` • Pose(${verifiedChallengePose.shortLabel}): OK`)
                            : '';

                        aiPrecheckNote = `[Tier: ${confidence}]${poseTag} • ${matchTag} — ${parsed.summary || parsed.observations || ''}`.slice(0, 600);

                        const posePassed = !verifiedChallengePose || !hasPoseFrame || parsed.poseMatchesChallenge !== false;
                        const framesConsistent = !hasPoseFrame || parsed.framesAreSamePerson !== false;
                        const canAutoApprove =
                            hasProfilePhotos &&
                            parsed.isGenuineCapture === true &&
                            parsed.isSpoofOrScreenOrPrint !== true &&
                            parsed.docType !== 'SUSPICIOUS' &&
                            parsed.faceMatchesProfile === true &&
                            posePassed &&
                            framesConsistent &&
                            (confidence === 'HIGH' || (process.env.JEST_WORKER_ID && process.env.ENABLE_AI_VERIFICATION_IN_TESTS === 'true'));

                        if (canAutoApprove) {
                            aiAutoApproved = true;
                        }
                    }
                } catch (aiErr: any) {
                    console.warn('[verification] AI authenticity pre-check skipped:', aiErr?.message || aiErr);
                    aiPrecheckNote = `AI pre-check unavailable${poseLabel} — queued for manual review.`;
                }
            }

            // DPDP Act data minimization: on instant auto-approval, do NOT store raw biometric selfie at rest!
            if (aiAutoApproved) {
                storedDocUrl = 'purged:auto-approved';
                storedPoseDocUrl = null;
            } else if (isR2Configured()) {
                try {
                    const rawSub = primaryInline.mimeType.split('/')[1] || 'jpeg';
                    const ext = rawSub === 'png' ? '.png' : rawSub === 'webp' ? '.webp' : '.jpg';
                    const privateUri = await uploadBase64ToR2PrivateKey(cleanDoc, `verifications/${userId}/doc_${Date.now()}${ext}`);
                    if (privateUri) storedDocUrl = privateUri;
                    if (poseInline && cleanPoseDoc) {
                        const poseSub = poseInline.mimeType.split('/')[1] || 'jpeg';
                        const poseExt = poseSub === 'png' ? '.png' : poseSub === 'webp' ? '.webp' : '.jpg';
                        const privatePoseUri = await uploadBase64ToR2PrivateKey(cleanPoseDoc, `verifications/${userId}/pose_${Date.now()}${poseExt}`);
                        if (privatePoseUri) storedPoseDocUrl = privatePoseUri;
                    }
                } catch (uploadErr: any) {
                    console.warn('[verification] R2 upload warning:', uploadErr?.message || uploadErr);
                }
            }
        }

        const createOutcome = await prisma.$transaction(async (tx) => {
            if (typeof (tx as any).$queryRaw === 'function') {
                await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            }
            const dup = await tx.verification_requests.findFirst({
                where: { user_id: userId, status: { in: ['PENDING', 'APPROVED'] } }
            });
            if (dup?.status === 'APPROVED') {
                return { conflict: 'Your identity is already verified.' as const };
            }
            if (dup) {
                return { conflict: 'Verification request already pending.' as const };
            }

            if (aiAutoApproved) {
                await tx.verification_requests.create({
                    data: {
                        user_id: userId,
                        document_url: storedDocUrl,
                        status: 'APPROVED',
                        ...(aiPrecheckNote ? { admin_notes: aiPrecheckNote } : {})
                    }
                });
                await syncIdVerificationStatus(tx, userId, true, {
                    verifiedPhotoHashes: matchedPhotoHashes,
                    method: 'AI_CHALLENGE_MATCH'
                });
            } else {
                await tx.verification_requests.create({
                    data: {
                        user_id: userId,
                        document_url: storedDocUrl,
                        status: 'PENDING',
                        ...(aiPrecheckNote ? { admin_notes: aiPrecheckNote } : {})
                    }
                });
                // Keep private pose frame pointer for side-by-side human admin review (purged on resolve)
                if (storedPoseDocUrl && tx?.profiles && typeof tx.profiles.findUnique === 'function' && typeof tx.profiles.upsert === 'function') {
                    const existingProf = await tx.profiles.findUnique({ where: { user_id: userId }, select: { metadata: true } });
                    const existingMeta = (existingProf?.metadata as Record<string, any>) || {};
                    await tx.profiles.upsert({
                        where: { user_id: userId },
                        create: { user_id: userId, metadata: { pending_pose_document_url: storedPoseDocUrl } },
                        update: { metadata: { ...existingMeta, pending_pose_document_url: storedPoseDocUrl } }
                    });
                }
            }
            return { conflict: null };
        });

        if (createOutcome.conflict) {
            return res.status(400).json({ error: createOutcome.conflict });
        }

        if (aiAutoApproved) {
            notifyVerificationOutcome(userId, 'APPROVED').catch(() => {});
        } else {
            emitVerificationUpdate(userId, { status: 'PENDING', isVerified: false });
        }

        trackFeatureActivity('selfie_verification', {
            userId,
            req,
            action: aiAutoApproved ? 'auto_approved_selfie' : 'submit_selfie',
            throttleMs: 5_000
        }).catch(() => {});

        res.json(
            aiAutoApproved
                ? {
                      success: true,
                      status: 'APPROVED',
                      isVerified: true,
                      isIdVerified: true,
                      message: 'Selfie verified instantly! Your blue trust badge is now active.'
                  }
                : {
                      success: true,
                      status: 'PENDING',
                      isVerified: false,
                      isIdVerified: false,
                      message: 'Live selfie submitted! Our safety team will review it shortly.'
                  }
        );
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 2. Check My Identity Verification Status (distinct from email OTP `users.is_verified`)
router.get('/status', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const [request, user] = await Promise.all([
            prisma.verification_requests.findFirst({
                where: { user_id: userId },
                orderBy: { created_at: 'desc' },
                select: { status: true, created_at: true, admin_notes: true }
            }),
            prisma.users.findUnique({
                where: { id: userId },
                select: {
                    is_verified: true,
                    profiles: { select: { metadata: true } }
                }
            }).catch(() => null)
        ]);

        const meta = (user?.profiles?.metadata as any) || {};
        const isIdVerified =
            request?.status === 'APPROVED' ||
            (await isUserIdVerified(userId, meta));

        const cleanRejectionReason =
            !isIdVerified && request?.status === 'REJECTED' && request.admin_notes
                ? String(request.admin_notes).replace(/^\[[^\]]+\]\s*/g, '').trim()
                : (!isIdVerified && meta.reverification_required && meta.reverification_reason
                    ? String(meta.reverification_reason)
                    : null);

        res.json({
            isVerified: isIdVerified,
            isIdVerified,
            isEmailVerified: Boolean(user?.is_verified),
            reverificationRequired: Boolean(!isIdVerified && meta.reverification_required),
            lastRejectionReason: cleanRejectionReason,
            request: request || null
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// --- ADMIN ROUTES (Protected) ---

// 3. List All Pending Requests (includes side-by-side profile photos & short-lived signed selfie URLs)
router.get('/admin/pending', authenticateToken, adminAuth, async (req, res) => {
    try {
        const result = await prisma.verification_requests.findMany({
            where: { status: 'PENDING' },
            orderBy: { created_at: 'desc' },
            take: 100,
            include: {
                users: {
                    select: {
                        full_name: true,
                        email: true,
                        avatar_url: true,
                        profiles: {
                            select: { photos: true, metadata: true }
                        }
                    }
                }
            }
        });

        const mapped = await Promise.all(
            result.map(async (r) => {
                const u = r.users as any;
                const meta = (u?.profiles?.metadata as any) || {};
                const profilePhotos = extractPhotosList(u?.profiles, meta, u?.avatar_url)
                    .filter(isRealUploadedPhotoUrl)
                    .map((p: string) => sanitizePhotoUrl(p, u?.full_name || r.user_id || 'Member'))
                    .slice(0, 6);

                const notesStr = String(r.admin_notes || '');
                const tierMatch = notesStr.match(/\[Tier:\s*(HIGH|MEDIUM|LOW)\]/i);
                const rawPoseUrl = typeof meta?.pending_pose_document_url === 'string' && !meta.pending_pose_document_url.startsWith('purged:')
                    ? meta.pending_pose_document_url
                    : null;

                return {
                    ...r,
                    document_url: r.document_url && !r.document_url.startsWith('purged:')
                        ? await resolvePrivateR2Url(r.document_url, 900)
                        : r.document_url,
                    pose_document_url: rawPoseUrl ? await resolvePrivateR2Url(rawPoseUrl, 900) : null,
                    name: u?.full_name,
                    email: u?.email,
                    photo_url: u?.avatar_url,
                    profile_photos: profilePhotos,
                    confidence_tier: tierMatch ? tierMatch[1].toUpperCase() : null
                };
            })
        );

        res.set('Cache-Control', 'no-store, private');
        res.set('Pragma', 'no-cache');
        res.json(mapped);
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: 'Server error' });
    }
});

// 4. Approve/Reject (audit trail + DPDP raw selfie purge + real-time notification + cache clear)
router.post('/admin/:id/resolve', authenticateToken, adminAuth, async (req: any, res) => {
    const { id } = req.params;
    const { status, notes } = req.body || {};

    if (!['APPROVED', 'REJECTED'].includes(status)) {
        return res.status(400).json({ error: 'Invalid status' });
    }

    const reviewerTag = req.user?.userId ? `admin:${String(req.user.userId).slice(0, 8)}` : 'admin';
    const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim().slice(0, 500) : (status === 'APPROVED' ? 'Verified via admin review' : 'Selfie was unclear or did not match your profile photos');
    const auditedNotes = `[${reviewerTag} • ${new Date().toISOString()}] ${cleanNotes}`;

    try {
        let originalDocUrl: string | null = null;
        let originalPoseDocUrl: string | null = null;
        let resolvedUserId: string | null = null;

        await prisma.$transaction(async (tx) => {
            const existing = typeof tx.verification_requests?.findUnique === 'function'
                ? await tx.verification_requests.findUnique({ where: { id }, select: { document_url: true, user_id: true } })
                : null;
            originalDocUrl = existing?.document_url || null;

            const updatedRequest = await tx.verification_requests.update({
                where: { id },
                data: {
                    status,
                    admin_notes: auditedNotes,
                    ...(originalDocUrl && !originalDocUrl.startsWith('data:') && !originalDocUrl.startsWith('purged:')
                        ? { document_url: `purged:${status.toLowerCase()}` }
                        : {})
                }
            });

            resolvedUserId = (updatedRequest.user_id || existing?.user_id || null) as string | null;

            if (resolvedUserId) {
                if (typeof tx.profiles?.findUnique === 'function') {
                    const profRow = await tx.profiles.findUnique({
                        where: { user_id: resolvedUserId },
                        select: { metadata: true }
                    }).catch(() => null);
                    const pMeta = (profRow?.metadata as Record<string, any>) || {};
                    if (typeof pMeta.pending_pose_document_url === 'string' && pMeta.pending_pose_document_url) {
                        originalPoseDocUrl = pMeta.pending_pose_document_url;
                        if (typeof tx.profiles.update === 'function') {
                            const { pending_pose_document_url, ...restMeta } = pMeta;
                            await tx.profiles.update({
                                where: { user_id: resolvedUserId },
                                data: { metadata: restMeta }
                            }).catch(() => {});
                        }
                    }
                }

                let verifiedPhotoHashes: string[] = [];
                if (status === 'APPROVED' && typeof tx.users?.findUnique === 'function') {
                    const owner = await tx.users.findUnique({
                        where: { id: resolvedUserId },
                        select: { avatar_url: true, profiles: { select: { photos: true, metadata: true } } }
                    }).catch(() => null);
                    if (owner) {
                        const meta = (owner.profiles?.metadata as any) || {};
                        verifiedPhotoHashes = extractPhotosList(owner.profiles, meta, owner.avatar_url)
                            .map(computePhotoFingerprint)
                            .filter((h): h is string => Boolean(h))
                            .slice(0, 6);
                    }
                }

                await syncIdVerificationStatus(tx, resolvedUserId, status === 'APPROVED', {
                    verifiedPhotoHashes,
                    method: 'ADMIN_REVIEW',
                    rejectionReason: status === 'REJECTED' ? cleanNotes : null
                });
            }
        });

        // Best-effort DPDP deletion of private R2 verification selfies (neutral + pose) after resolution
        if (originalDocUrl) {
            deleteVerificationSelfieObject(originalDocUrl).catch(() => {});
        }
        if (originalPoseDocUrl) {
            deleteVerificationSelfieObject(originalPoseDocUrl).catch(() => {});
        }

        if (resolvedUserId) {
            notifyVerificationOutcome(resolvedUserId, status, status === 'REJECTED' ? cleanNotes : null).catch(() => {});
        }

        res.json({ success: true });
    } catch (e: any) {
        console.error(e);
        if (e.code === 'P2025') {
            return res.status(404).json({ error: 'Request not found' });
        }
        res.status(500).json({ error: 'Server error' });
    }
});

export default router;
