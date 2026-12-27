import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { trackFeatureActivity } from '../services/featureAnalytics';

const router = express.Router();

// Get Wallet Balance
router.get('/balance', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;

        const user = await prisma.users.findUnique({
            where: { id: userId },
            select: { coins: true }
        });

        if (!user) return res.status(404).json({ error: "User not found" });

        const transactions = await prisma.transactions.findMany({
            where: { user_id: userId },
            orderBy: { created_at: 'desc' },
            take: 20
        });

        res.json({
            balance: user.coins || 0,
            history: transactions
        });
    } catch (e) {
        console.error(e);
        res.status(500).json({ error: "Failed to fetch balance" });
    }
});

const GIFT_CATALOG: Record<string, number> = {
    rose: 10,
    coffee: 25,
    chocolate: 50,
    diamond: 100,
    ring: 500,
    castle: 1000,
};

// Send Gift
router.post('/gift', authenticateToken, async (req: any, res) => {
    const { toUserId, giftId } = req.body;
    const userId = req.user.userId;
    const rawIdemKey = req.headers?.['idempotency-key'] || req.body?.idempotencyKey;
    const idempotencyKey = typeof rawIdemKey === 'string' && rawIdemKey.trim()
        ? rawIdemKey.trim().slice(0, 128)
        : null;

    const normalizedGiftId = typeof giftId === 'string' ? giftId.trim().toLowerCase() : '';
    const authoritativeCost = GIFT_CATALOG[normalizedGiftId];

    if (!toUserId || typeof toUserId !== 'string' || !authoritativeCost) {
        return res.status(400).json({ error: "Invalid gift details" });
    }
    if (String(toUserId) === String(userId)) {
        return res.status(400).json({ error: "Cannot send a gift to yourself" });
    }

    try {
        const [recipient, blockRecord] = await Promise.all([
            prisma.users.findUnique({ where: { id: toUserId }, select: { id: true, is_banned: true, is_deactivated: true } }),
            prisma.blocks.findFirst({
                where: {
                    OR: [
                        { blocker_id: userId, blocked_id: toUserId },
                        { blocker_id: toUserId, blocked_id: userId },
                    ],
                },
                select: { blocker_id: true },
            }),
        ]);
        if (!recipient || recipient.is_banned || recipient.is_deactivated) {
            return res.status(404).json({ error: "Recipient not found" });
        }
        if (blockRecord) {
            return res.status(403).json({ error: "Cannot send a gift to this user" });
        }

        const txResult = await prisma.$transaction(async (tx) => {
            if (typeof (tx as any).$queryRaw === 'function') {
                await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            }

            if (idempotencyKey) {
                const existingTx = await tx.transactions.findFirst({
                    where: {
                        user_id: userId,
                        type: 'SPEND',
                        metadata: { path: ['idempotencyKey'], equals: idempotencyKey } as any
                    }
                });
                if (existingTx) {
                    const currentUser = await tx.users.findUnique({ where: { id: userId }, select: { coins: true } });
                    return { duplicate: true, newBalance: currentUser?.coins ?? 0 };
                }
            }

            // Atomic Deduction using authoritative server-side gift price
            const updateResult = await tx.users.updateMany({
                where: {
                    id: userId,
                    coins: { gte: authoritativeCost }
                },
                data: {
                    coins: { decrement: authoritativeCost }
                }
            });

            if (updateResult.count === 0) {
                throw new Error("Insufficient coins");
            }

            // Record Transaction
            await tx.transactions.create({
                data: {
                    user_id: userId,
                    type: 'SPEND',
                    amount: authoritativeCost,
                    currency: 'COINS',
                    description: `Sent Gift: ${normalizedGiftId}`,
                    metadata: { toUserId, giftId: normalizedGiftId, ...(idempotencyKey ? { idempotencyKey } : {}) },
                    status: 'SUCCESS'
                }
            });

            const updatedUser = await tx.users.findUnique({ where: { id: userId }, select: { coins: true } });
            return { duplicate: false, newBalance: updatedUser?.coins ?? 0 };
        });

        if (!txResult.duplicate) {
            trackFeatureActivity('gifts', { userId, req, action: 'send_gift', metadata: { giftId: normalizedGiftId, cost: authoritativeCost }, throttleMs: 5_000 }).catch(() => {});
        }
        res.json({ success: true, duplicate: txResult.duplicate, newBalance: txResult.newBalance });

    } catch (e: any) {
        if (e.message === "Insufficient coins") {
            return res.status(402).json({ error: "Insufficient coins" });
        }
        console.error("Gift Failed", e);
        res.status(500).json({ error: "Transaction failed" });
    }
});

// Purchase Profile Boost
router.post('/boost', authenticateToken, async (req: any, res) => {
    const userId = req.user.userId;
    const BOOST_COST = 50;
    const DURATION_MINUTES = 30;
    const rawIdemKey = req.headers?.['idempotency-key'] || req.body?.idempotencyKey;
    const idempotencyKey = typeof rawIdemKey === 'string' && rawIdemKey.trim()
        ? rawIdemKey.trim().slice(0, 128)
        : null;

    try {
        const txResult = await prisma.$transaction(async (tx) => {
            if (typeof (tx as any).$queryRaw === 'function') {
                await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            }

            if (idempotencyKey) {
                const existingTx = await tx.transactions.findFirst({
                    where: {
                        user_id: userId,
                        type: 'SPEND',
                        metadata: { path: ['idempotencyKey'], equals: idempotencyKey } as any
                    }
                });
                if (existingTx) {
                    const currentUser = await tx.users.findUnique({ where: { id: userId }, select: { coins: true, boost_expires_at: true } });
                    return { duplicate: true, newBalance: currentUser?.coins ?? 0, expiresAt: currentUser?.boost_expires_at };
                }
            }

            // Atomic Deduction
            const updateResult = await tx.users.updateMany({
                where: {
                    id: userId,
                    coins: { gte: BOOST_COST }
                },
                data: {
                    coins: { decrement: BOOST_COST }
                }
            });

            if (updateResult.count === 0) {
                throw new Error("Insufficient coins");
            }

            const existing = await tx.users.findUnique({ where: { id: userId }, select: { boost_expires_at: true, coins: true } });
            const baseMs = Math.max(Date.now(), existing?.boost_expires_at ? new Date(existing.boost_expires_at).getTime() : 0);
            const expiresAt = new Date(baseMs + DURATION_MINUTES * 60 * 1000);

            await tx.users.update({
                where: { id: userId },
                data: {
                    is_boosted: true,
                    boost_expires_at: expiresAt
                }
            });

            // Record Transaction
            await tx.transactions.create({
                data: {
                    user_id: userId,
                    type: 'SPEND',
                    amount: BOOST_COST,
                    currency: 'COINS',
                    description: `Profile Boost (${DURATION_MINUTES} mins)`,
                    ...(idempotencyKey ? { metadata: { idempotencyKey } } : {}),
                    status: 'SUCCESS'
                }
            });

            return { duplicate: false, newBalance: existing?.coins ?? 0, expiresAt };
        });

        try { require('./matches').matchCache.clear(); } catch (_) {}
        if (!txResult.duplicate) {
            trackFeatureActivity('monetization', { userId, req, action: 'profile_boost', throttleMs: 10_000 }).catch(() => {});
        }
        res.json({ success: true, duplicate: txResult.duplicate, newBalance: txResult.newBalance, boostExpiresAt: txResult.expiresAt, message: "Profile Boosted!" });

    } catch (e: any) {
        if (e.message === "Insufficient coins") {
            return res.status(402).json({ error: `Insufficient coins. Need ${BOOST_COST} coins.` });
        }
        console.error("Boost Failed", e);
        res.status(500).json({ error: "Failed to activate boost" });
    }
});

/**
 * GET /api/wallet/streak
 * Deprecated: Daily check-in coins feature discontinued
 */
router.get('/streak', authenticateToken, async (req: any, res) => {
    return res.json({
        streakCount: 0,
        canClaimToday: false,
        message: 'Daily check-in streak rewards have been discontinued.'
    });
});

/**
 * POST /api/wallet/streak/claim
 * Deprecated: Daily check-in coins feature discontinued
 */
router.post('/streak/claim', authenticateToken, async (req: any, res) => {
    return res.status(410).json({
        error: 'Daily check-in streak rewards have been discontinued.'
    });
});

/**
 * POST /api/wallet/spark/claim
 * Claims daily chemistry spark reward (+15 coins)
 */
router.post('/spark/claim', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const todayStr = new Date().toISOString().split('T')[0];

        const SPARK_COINS = 15;
        const outcome = await prisma.$transaction(async (tx) => {
            // Serialize concurrent reward claims for the same user in PostgreSQL
            if (typeof (tx as any).$executeRaw === 'function') {
                await (tx as any).$executeRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            }

            const profile = await tx.profiles.findUnique({
                where: { user_id: userId },
                select: { metadata: true }
            });

            const meta: any = (profile?.metadata && typeof profile.metadata === 'object') ? profile.metadata : {};
            if (meta.last_spark_claimed_date === todayStr) {
                return { alreadyClaimed: true, newBalance: 0 };
            }

            const updatedUser = await tx.users.update({
                where: { id: userId },
                data: { coins: { increment: SPARK_COINS } },
                select: { coins: true }
            });

            const updatedMeta = { ...meta, last_spark_claimed_date: todayStr };
            await tx.profiles.upsert({
                where: { user_id: userId },
                create: { user_id: userId, metadata: updatedMeta },
                update: { metadata: updatedMeta }
            });

            await tx.transactions.create({
                data: {
                    user_id: userId,
                    type: 'REWARD',
                    amount: SPARK_COINS,
                    currency: 'COINS',
                    description: 'Daily Chemistry Spark Reward',
                    status: 'SUCCESS'
                }
            });

            return { alreadyClaimed: false, newBalance: updatedUser?.coins || 0 };
        });

        if (outcome.alreadyClaimed) {
            return res.json({ success: true, alreadyClaimed: true, message: "Today's spark reward already claimed" });
        }

        trackFeatureActivity('monetization', { userId, req, action: 'claim_daily_spark', throttleMs: 60_000 }).catch(() => {});
        return res.json({
            success: true,
            coinsAwarded: SPARK_COINS,
            newBalance: outcome.newBalance,
            message: `🎉 +${SPARK_COINS} coins added to your wallet!`
        });
    } catch (e: any) {
        console.error('Failed to claim spark reward', e);
        return res.status(500).json({ error: 'Failed to claim daily spark reward' });
    }
});

/**
 * POST /api/wallet/ad-reward
 * Grants a daily-capped reward for watching a rewarded video ad (coins, direct_message, or media_pass).
 */
router.post('/ad-reward', authenticateToken, async (req: any, res) => {
    try {
        const userId = req.user.userId;
        const rewardType = typeof req.body?.rewardType === 'string' ? req.body.rewardType : '';
        if (!['coins', 'direct_message', 'media_pass'].includes(rewardType)) {
            return res.status(400).json({ error: 'Invalid reward type' });
        }

        const todayStr = new Date().toISOString().split('T')[0];
        const COIN_AD_DAILY_CAP = 5;
        const COINS_PER_AD = 15;
        const DM_AD_DAILY_CAP = 3;
        const DM_PER_AD = 1;

        const outcome = await prisma.$transaction(async (tx) => {
            // Serialize concurrent ad reward claims for the same user in PostgreSQL
            if (typeof (tx as any).$executeRaw === 'function') {
                await (tx as any).$executeRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
            }

            const profile = await tx.profiles.findUnique({
                where: { user_id: userId },
                select: { metadata: true }
            });
            const meta: any = (profile?.metadata && typeof profile.metadata === 'object') ? profile.metadata : {};
            const currentRewards = (meta.ad_rewards && meta.ad_rewards.date === todayStr)
                ? {
                    date: todayStr,
                    coins_count: Number(meta.ad_rewards.coins_count) || 0,
                    dm_count: Number(meta.ad_rewards.dm_count) || 0,
                    media_pass_count: Number(meta.ad_rewards.media_pass_count) || 0,
                }
                : { date: todayStr, coins_count: 0, dm_count: 0, media_pass_count: 0 };

            if (rewardType === 'coins' && currentRewards.coins_count >= COIN_AD_DAILY_CAP) {
                return { limitReached: true, cap: COIN_AD_DAILY_CAP, label: 'Coin ad rewards' };
            }
            if (rewardType === 'direct_message' && currentRewards.dm_count >= DM_AD_DAILY_CAP) {
                return { limitReached: true, cap: DM_AD_DAILY_CAP, label: 'Direct Message ad rewards' };
            }

            let coinsAwarded = 0;
            let dmAwarded = 0;
            if (rewardType === 'coins') {
                currentRewards.coins_count += 1;
                coinsAwarded = COINS_PER_AD;
            } else if (rewardType === 'direct_message') {
                currentRewards.dm_count += 1;
                dmAwarded = DM_PER_AD;
            } else {
                currentRewards.media_pass_count += 1;
            }

            const updatedMeta = { ...meta, ad_rewards: currentRewards };
            await tx.profiles.upsert({
                where: { user_id: userId },
                create: { user_id: userId, metadata: updatedMeta },
                update: { metadata: updatedMeta }
            });

            let userState: { coins: number | null; free_direct_messages: number | null } | null = null;
            if (coinsAwarded > 0) {
                userState = await tx.users.update({
                    where: { id: userId },
                    data: { coins: { increment: coinsAwarded } },
                    select: { coins: true, free_direct_messages: true }
                });
                await tx.transactions.create({
                    data: {
                        user_id: userId,
                        type: 'REWARD',
                        amount: coinsAwarded,
                        currency: 'COINS',
                        description: 'Rewarded Video Ad (+15 Coins)',
                        status: 'SUCCESS'
                    }
                });
            } else if (dmAwarded > 0) {
                userState = await tx.users.update({
                    where: { id: userId },
                    data: { free_direct_messages: { increment: dmAwarded } },
                    select: { coins: true, free_direct_messages: true }
                });
                await tx.transactions.create({
                    data: {
                        user_id: userId,
                        type: 'REWARD',
                        amount: dmAwarded,
                        currency: 'DM_CREDIT',
                        description: 'Rewarded Video Ad (+1 Free Direct Message)',
                        status: 'SUCCESS'
                    }
                });
            } else {
                userState = await tx.users.findUnique({
                    where: { id: userId },
                    select: { coins: true, free_direct_messages: true }
                });
            }

            return {
                limitReached: false,
                coinsAwarded,
                dmAwarded,
                newBalance: userState?.coins ?? 0,
                freeDirectMessages: userState?.free_direct_messages ?? 0,
                dailyRemaining: rewardType === 'coins'
                    ? COIN_AD_DAILY_CAP - currentRewards.coins_count
                    : rewardType === 'direct_message'
                        ? DM_AD_DAILY_CAP - currentRewards.dm_count
                        : null
            };
        });

        if (outcome.limitReached) {
            return res.status(429).json({
                error: `Daily limit of ${outcome.cap} ${outcome.label} reached. Come back tomorrow or upgrade to VIP!`,
                limitReached: true
            });
        }

        trackFeatureActivity('monetization', { userId, req, action: `ad_reward_${rewardType}`, throttleMs: 10_000 }).catch(() => {});
        return res.json({
            success: true,
            rewardType,
            coinsAwarded: outcome.coinsAwarded,
            dmAwarded: outcome.dmAwarded,
            newBalance: outcome.newBalance,
            freeDirectMessages: outcome.freeDirectMessages,
            dailyRemaining: outcome.dailyRemaining
        });
    } catch (e: any) {
        console.error('Failed to claim ad reward', e);
        return res.status(500).json({ error: 'Failed to claim ad reward' });
    }
});

export default router;
