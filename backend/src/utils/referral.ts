import { hasValidPhoto, extractPhotosList } from './photoUrl';

export const REFERRAL_REWARD_COINS = 50;
export const REFERRAL_SIGNUP_BONUS_COINS = 20;
export const MAX_REFERRAL_REWARDS_PER_DAY = 10;
export const PHOTO_UPLOAD_BONUS_COINS = 50;

/**
 * Normalizes a referral code entered by a user or parsed from URL query params.
 * Accepts both bare referral codes (`SAIT1A2B3C`) and formatted Profile IDs (`LP-SAIT1A2B3C`).
 */
export function normalizeReferralCodeInput(rawCode: unknown): string {
    if (typeof rawCode !== 'string' && typeof rawCode !== 'number') return '';
    const trimmed = String(rawCode).trim().toUpperCase();
    if (!trimmed) return '';
    return trimmed.replace(/^LP-/, '').trim();
}

/**
 * Resolves a referrer's user ID from a submitted referral code while preventing self-referrals.
 */
export async function resolveReferrerId(
    tx: any,
    rawReferralCode: unknown,
    excludeUserId?: string
): Promise<string | null> {
    const cleanCode = normalizeReferralCodeInput(rawReferralCode);
    if (!cleanCode || !tx?.users) return null;

    let referrer = typeof tx.users.findUnique === 'function'
        ? await tx.users.findUnique({ where: { referral_code: cleanCode } })
        : null;

    if (!referrer && typeof tx.users.findFirst === 'function') {
        referrer = await tx.users.findFirst({
            where: { referral_code: { equals: cleanCode, mode: 'insensitive' } },
            select: { id: true }
        });
    }

    if (!referrer?.id) return null;
    if (excludeUserId && referrer.id === excludeUserId) return null;
    return referrer.id;
}

/**
 * Returns true when the user has at least one genuine uploaded photo
 * (excluding DiceBear fallbacks, default avatars, and raw Google OAuth placeholder photos).
 */
export function hasUploadedRealPhoto(photos: unknown[]): boolean {
    if (!Array.isArray(photos) || photos.length === 0) return false;
    return photos.some((p) => {
        if (typeof p !== 'string') return false;
        const trimmed = p.trim();
        if (!hasValidPhoto(trimmed)) return false;
        if (trimmed.includes('googleusercontent.com')) return false;
        return true;
    });
}

/**
 * Awards deferred referral coins (50 to referrer up to 10/day, 20 to referred user)
 * once the referred user has completed full onboarding and uploaded a real photo.
 * Runs in its own isolated transaction so a missing referrer or ledger failure
 * never aborts the user's profile save.
 */
export async function processDeferredReferralReward(
    db: any,
    userId: string
): Promise<{ awarded: boolean; referrerCredited: boolean; reason?: string }> {
    const run = async (tx: any) => {
        if (typeof tx?.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        }
        const currentUser = await tx.users.findUnique({
            where: { id: userId },
            select: {
                id: true,
                referred_by: true,
                age: true,
                gender: true,
                avatar_url: true,
                profiles: { select: { metadata: true, photos: true } }
            }
        });

        if (!currentUser || !currentUser.referred_by) {
            return { awarded: false, referrerCredited: false, reason: 'not_referred' };
        }
        if (currentUser.referred_by === currentUser.id) {
            return { awarded: false, referrerCredited: false, reason: 'self_referral' };
        }

        const meta = (currentUser.profiles?.metadata as any) || {};
        const effectiveAge = currentUser.age || meta.age;
        const effectiveGender = currentUser.gender || meta.gender;
        if (meta.onboarding_completed !== true || !effectiveAge || !effectiveGender) {
            return { awarded: false, referrerCredited: false, reason: 'onboarding_incomplete' };
        }

        const userPhotos = extractPhotosList(currentUser.profiles, meta, currentUser.avatar_url);
        if (!hasUploadedRealPhoto(userPhotos)) {
            return { awarded: false, referrerCredited: false, reason: 'photo_required' };
        }

        const existingBonus = await tx.transactions.findFirst({
            where: {
                user_id: currentUser.id,
                type: 'REFERRAL_BONUS'
            }
        });
        if (existingBonus) {
            return { awarded: false, referrerCredited: false, reason: 'already_awarded' };
        }

        let referrerCredited = false;
        if (typeof tx?.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${currentUser.referred_by}::uuid FOR UPDATE`;
        }
        const referrerExists = await tx.users.findUnique({
            where: { id: currentUser.referred_by },
            select: { id: true }
        });

        if (referrerExists?.id) {
            const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const referrerRewardsToday = await tx.transactions.count({
                where: {
                    user_id: currentUser.referred_by,
                    type: 'REFERRAL_REWARD',
                    created_at: { gte: dayAgo }
                }
            });

            if (referrerRewardsToday < MAX_REFERRAL_REWARDS_PER_DAY) {
                await tx.users.update({
                    where: { id: currentUser.referred_by },
                    data: { coins: { increment: REFERRAL_REWARD_COINS } }
                });
                await tx.transactions.create({
                    data: {
                        user_id: currentUser.referred_by,
                        amount: REFERRAL_REWARD_COINS,
                        type: 'REFERRAL_REWARD',
                        currency: 'COINS',
                        status: 'SUCCESS',
                        description: 'Referral Bonus',
                        metadata: { referredUser: currentUser.id }
                    }
                });
                referrerCredited = true;
            }
        }

        await tx.users.update({
            where: { id: currentUser.id },
            data: { coins: { increment: REFERRAL_SIGNUP_BONUS_COINS } }
        });
        await tx.transactions.create({
            data: {
                user_id: currentUser.id,
                amount: REFERRAL_SIGNUP_BONUS_COINS,
                type: 'REFERRAL_BONUS',
                currency: 'COINS',
                status: 'SUCCESS',
                description: 'Signup Bonus',
                metadata: { referrer: currentUser.referred_by }
            }
        });

        return { awarded: true, referrerCredited };
    };

    try {
        if (typeof db?.$transaction === 'function') {
            return await db.$transaction(run);
        }
        return await run(db);
    } catch (err: any) {
        console.warn('[referral] Deferred referral reward error:', err?.message || err);
        return { awarded: false, referrerCredited: false, reason: 'error' };
    }
}

/**
 * Awards the one-time 50-coin photo upload bonus once the user saves a real photo.
 * Executed in its own transaction so ledger errors never abort a profile save.
 */
export async function awardPhotoUploadBonus(db: any, userId: string): Promise<boolean> {
    const run = async (tx: any) => {
        if (typeof tx?.$queryRaw === 'function') {
            await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
        }
        const existingPhotoBonus = await tx.transactions.findFirst({
            where: {
                user_id: userId,
                type: 'REWARD',
                description: 'Bonus for uploading profile photo'
            }
        });
        if (existingPhotoBonus) return false;

        await tx.users.update({
            where: { id: userId },
            data: { coins: { increment: PHOTO_UPLOAD_BONUS_COINS } }
        });
        await tx.transactions.create({
            data: {
                user_id: userId,
                amount: PHOTO_UPLOAD_BONUS_COINS,
                type: 'REWARD',
                currency: 'COINS',
                status: 'SUCCESS',
                description: 'Bonus for uploading profile photo',
                metadata: { reason: 'PHOTO_UPLOAD_BONUS' }
            }
        });
        return true;
    };

    try {
        if (typeof db?.$transaction === 'function') {
            return await db.$transaction(run);
        }
        return await run(db);
    } catch (err: any) {
        console.warn('[profile] Photo bonus processing error:', err?.message || err);
        return false;
    }
}
