import express from 'express';
import { prisma } from '../prisma';
import { authenticateToken } from '../middleware/auth';
import { sanitizePhotoUrl } from '../utils/photoUrl';
import { invalidateUserMatchCache } from './matches';

export function createInteractionBlocksRouter() {
    const router = express.Router();

    // Block User
    router.post('/block', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;
            const { blockedId } = req.body;

            if (!blockedId) return res.status(400).json({ error: "Missing blockedId" });

            await prisma.blocks.upsert({
                where: {
                    blocker_id_blocked_id: {
                        blocker_id: userId,
                        blocked_id: blockedId
                    }
                },
                create: { blocker_id: userId, blocked_id: blockedId },
                update: {}
            });

            await prisma.matches.deleteMany({
                where: {
                    OR: [
                        { user_a_id: userId, user_b_id: blockedId },
                        { user_a_id: blockedId, user_b_id: userId }
                    ]
                }
            });

            await prisma.interactions.deleteMany({
                where: {
                    OR: [
                        { from_user_id: userId, to_user_id: blockedId },
                        { from_user_id: blockedId, to_user_id: userId }
                    ]
                }
            });

            invalidateUserMatchCache(userId);
            invalidateUserMatchCache(blockedId);

            res.json({ success: true, message: "User blocked" });
        } catch (e) {
            console.error("Block Error", e);
            res.status(500).json({ error: "Failed to block user" });
        }
    });

    // Unblock User (Supports DELETE /block/:blockedId, DELETE /unblock/:blockedId, and POST /unblock)
    const handleUnblock = async (userId: string, blockedId: string, res: any) => {
        try {
            if (!blockedId) return res.status(400).json({ error: "Missing blockedId" });

            await prisma.blocks.deleteMany({
                where: {
                    blocker_id: userId,
                    blocked_id: blockedId
                }
            });

            invalidateUserMatchCache(userId);
            invalidateUserMatchCache(blockedId);

            res.json({ success: true, message: "User unblocked" });
        } catch (e) {
            console.error("Unblock Error", e);
            res.status(500).json({ error: "Failed to unblock user" });
        }
    };

    router.delete('/block/:blockedId', authenticateToken, async (req: any, res) => {
        await handleUnblock(req.user.userId, req.params.blockedId, res);
    });

    router.delete('/unblock/:blockedId', authenticateToken, async (req: any, res) => {
        await handleUnblock(req.user.userId, req.params.blockedId, res);
    });

    router.post('/unblock', authenticateToken, async (req: any, res) => {
        await handleUnblock(req.user.userId, req.body.blockedId, res);
    });

    // Get Blocked Users
    router.get('/blocked', authenticateToken, async (req: any, res) => {
        try {
            const userId = req.user.userId;

            const blocks = await prisma.blocks.findMany({
                where: { blocker_id: userId },
                include: {
                    users_blocks_blocked_idTousers: {
                        select: { full_name: true, avatar_url: true }
                    }
                }
            });

            const formatted = blocks.map(b => ({
                blocked_id: b.blocked_id,
                full_name: b.users_blocks_blocked_idTousers.full_name,
                avatar_url: sanitizePhotoUrl(b.users_blocks_blocked_idTousers.avatar_url, b.users_blocks_blocked_idTousers.full_name || 'User'),
                created_at: b.created_at
            }));

            res.json(formatted);
        } catch (e) {
            console.error("Get Blocked Error", e);
            res.status(500).json({ error: "Failed to fetch blocked users" });
        }
    });

    return router;
}
