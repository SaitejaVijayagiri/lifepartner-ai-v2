import crypto from 'crypto';
import { prisma } from '../prisma';
import { extractR2PrivateKey, deleteFromR2 } from '../services/r2Storage';

export interface VerificationPoseChallenge {
    poseId: 'smile_clear' | 'tilt_left' | 'tilt_right' | 'two_fingers';
    instruction: string;
    shortLabel: string;
    hint: string;
}

export const VERIFICATION_POSE_CHALLENGES: VerificationPoseChallenge[] = [
    {
        poseId: 'smile_clear',
        instruction: 'Give a clear natural smile looking straight at the camera',
        shortLabel: 'Smile naturally',
        hint: 'Keep your full face visible inside the oval with both eyes open.'
    },
    {
        poseId: 'tilt_left',
        instruction: 'Slightly turn or tilt your head to the left',
        shortLabel: 'Slight left turn',
        hint: 'Keep your face inside the oval so your eyes and nose remain clearly visible.'
    },
    {
        poseId: 'tilt_right',
        instruction: 'Slightly turn or tilt your head to the right',
        shortLabel: 'Slight right turn',
        hint: 'Keep your face inside the oval so your eyes and nose remain clearly visible.'
    },
    {
        poseId: 'two_fingers',
        instruction: 'Hold up two fingers (peace sign) near your cheek',
        shortLabel: '2-finger peace sign',
        hint: 'Do not cover your eyes or mouth with your hand.'
    }
];

const CHALLENGE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_USED_NONCES = 10_000;
const usedChallengeNonces = new Map<string, number>();

function getChallengeSecret(): string {
    return (
        process.env.VERIFICATION_CHALLENGE_SECRET ||
        process.env.JWT_SECRET ||
        'lifepartner-verification-challenge-dev-key'
    );
}

function pruneExpiredNonces(now = Date.now()) {
    if (usedChallengeNonces.size < 2000) return;
    for (const [nonce, exp] of usedChallengeNonces.entries()) {
        if (exp <= now) usedChallengeNonces.delete(nonce);
    }
    if (usedChallengeNonces.size > MAX_USED_NONCES) {
        const overflow = usedChallengeNonces.size - MAX_USED_NONCES;
        let removed = 0;
        for (const key of usedChallengeNonces.keys()) {
            usedChallengeNonces.delete(key);
            removed++;
            if (removed >= overflow) break;
        }
    }
}

/**
 * Generates a stateless HMAC-signed live selfie pose challenge token bound to the user.
 */
export function buildVerificationChallenge(userId: string) {
    const idx = crypto.randomInt(0, VERIFICATION_POSE_CHALLENGES.length);
    const challenge = VERIFICATION_POSE_CHALLENGES[idx];
    const nonce = crypto.randomBytes(12).toString('hex');
    const issuedAt = Date.now();
    const expiresAt = issuedAt + CHALLENGE_TTL_MS;

    const payload = Buffer.from(
        JSON.stringify({ u: userId, p: challenge.poseId, n: nonce, iat: issuedAt, exp: expiresAt })
    ).toString('base64url');

    const sig = crypto
        .createHmac('sha256', getChallengeSecret())
        .update(payload)
        .digest('base64url');

    return {
        challengeToken: `${payload}.${sig}`,
        poseId: challenge.poseId,
        instruction: challenge.instruction,
        shortLabel: challenge.shortLabel,
        hint: challenge.hint,
        expiresAt: new Date(expiresAt).toISOString()
    };
}

/**
 * Verifies a server-issued pose challenge token (signature, user binding, expiry, replay guard).
 */
export function verifyChallengeToken(
    token: string,
    userId: string,
    consumeNonce = false
): { valid: boolean; pose?: VerificationPoseChallenge; error?: string } {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
        return { valid: false, error: 'Invalid verification session. Please restart the selfie check.' };
    }

    const [payload, sig] = token.split('.');
    if (!payload || !sig) {
        return { valid: false, error: 'Malformed verification session. Please restart the selfie check.' };
    }

    const expectedSig = crypto
        .createHmac('sha256', getChallengeSecret())
        .update(payload)
        .digest('base64url');

    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        return { valid: false, error: 'Verification challenge signature mismatch. Please try again.' };
    }

    try {
        const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!parsed || String(parsed.u) !== String(userId)) {
            return { valid: false, error: 'Verification session does not belong to your account.' };
        }
        const now = Date.now();
        if (typeof parsed.exp !== 'number' || now > parsed.exp) {
            return { valid: false, error: 'Verification session expired. Please take a fresh live selfie.' };
        }
        const nonce = String(parsed.n || '');
        if (!nonce) {
            return { valid: false, error: 'Invalid verification nonce. Please restart.' };
        }
        pruneExpiredNonces(now);
        if (usedChallengeNonces.has(nonce)) {
            return { valid: false, error: 'This selfie challenge was already submitted. Please start a fresh check.' };
        }
        const pose = VERIFICATION_POSE_CHALLENGES.find(p => p.poseId === parsed.p);
        if (!pose) {
            return { valid: false, error: 'Unknown verification pose challenge. Please restart.' };
        }
        if (consumeNonce) {
            usedChallengeNonces.set(nonce, parsed.exp);
        }
        return { valid: true, pose };
    } catch {
        return { valid: false, error: 'Corrupted verification session. Please restart the selfie check.' };
    }
}

/**
 * Generates a short deterministic fingerprint for a profile photo URL (or base64 image)
 * so we can detect bait-and-switch replacement of verified photos without storing extra images.
 */
export function computePhotoFingerprint(photo: string | null | undefined): string | null {
    if (!photo || typeof photo !== 'string') return null;
    const raw = photo.trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();
    if (
        lower.includes('dicebear.com') ||
        lower.includes('ui-avatars.com') ||
        lower.includes('avatar-fallback') ||
        lower.includes('default-avatar') ||
        lower.startsWith('data:image/svg')
    ) {
        return null;
    }
    const normalized = raw.startsWith('data:') ? raw : raw.split('?')[0].trim();
    return crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

/**
 * Checks whether a URL is a real uploaded photo (excluding placeholders/defaults).
 */
export function isRealUploadedPhotoUrl(photo: string | null | undefined): boolean {
    return computePhotoFingerprint(photo) !== null;
}

/**
 * Best-effort deletion of a private verification selfie from Cloudflare R2 (DPDP Act data minimization).
 */
export async function deleteVerificationSelfieObject(documentUrl: string | null | undefined): Promise<boolean> {
    if (!documentUrl || typeof documentUrl !== 'string') return false;
    if (documentUrl.startsWith('purged:') || documentUrl.startsWith('data:')) return false;
    const key = extractR2PrivateKey(documentUrl);
    if (!key) return false;
    try {
        return await deleteFromR2(key, true);
    } catch {
        return false;
    }
}

/**
 * Checks whether a profile has completed genuine identity/selfie verification
 * (distinct from basic email/OTP account activation in `users.is_verified`).
 */
export function hasMetadataIdVerification(meta: any): boolean {
    if (!meta || typeof meta !== 'object') return false;
    return meta.id_verified === true;
}

/**
 * Batch-fetches user IDs that have an APPROVED identity verification request.
 * Safe against partial Prisma mocks in unit tests.
 */
export async function getApprovedVerificationUserIds(userIds: string[]): Promise<Set<string>> {
    const approved = new Set<string>();
    const cleanIds = Array.from(new Set(userIds.filter(Boolean)));
    if (cleanIds.length === 0) return approved;

    try {
        const vr = (prisma as any)?.verification_requests;
        if (vr && typeof vr.findMany === 'function') {
            const rows = await vr.findMany({
                where: {
                    user_id: { in: cleanIds },
                    status: 'APPROVED'
                },
                select: { user_id: true }
            });
            for (const row of rows || []) {
                if (row?.user_id) approved.add(row.user_id);
            }
        }
    } catch {
        // Non-fatal: callers still check metadata.id_verified
    }
    return approved;
}

/**
 * Resolves true ID verification status for a single user.
 */
export async function isUserIdVerified(userId: string, meta?: any): Promise<boolean> {
    if (hasMetadataIdVerification(meta)) return true;
    try {
        const vr = (prisma as any)?.verification_requests;
        if (vr && typeof vr.findFirst === 'function') {
            const approved = await vr.findFirst({
                where: { user_id: userId, status: 'APPROVED' },
                select: { id: true, status: true }
            });
            if (!approved) return false;
            return approved.status ? approved.status === 'APPROVED' : true;
        }
    } catch {
        return false;
    }
    return false;
}
