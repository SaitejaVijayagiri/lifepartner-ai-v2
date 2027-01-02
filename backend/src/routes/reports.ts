import express from 'express';
import { prisma } from '../prisma';
import { getIO } from '../socket';
import { authenticateToken } from '../middleware/auth';
import { adminAuth } from '../middleware/adminAuth';
import { trackGrowthEvent } from '../services/growthAnalytics';
import { checkAndApplyAutoQuarantine } from '../services/autoQuarantine';

const router = express.Router();

// POST /reports - Create a new user report
router.post('/', authenticateToken, async (req: any, res) => {
    try {
        const reporterId = req.user.userId;
        const { reportedId, reason, details } = req.body;

        if (!reportedId || !reason) {
            return res.status(400).json({ error: "Missing required fields: reportedId, reason" });
        }
        if (String(reportedId) === String(reporterId)) {
            return res.status(400).json({ error: "You cannot report yourself" });
        }

        const safeReason = String(reason).trim().slice(0, 120);
        const safeDetails = details !== undefined && details !== null ? String(details).trim().slice(0, 2000) : undefined;
        if (!safeReason) {
            return res.status(400).json({ error: "Missing required fields: reportedId, reason" });
        }

        const existingOpenReport = typeof (prisma.reports as any)?.findFirst === 'function'
            ? await prisma.reports.findFirst({
                where: {
                    reporter_id: reporterId,
                    reported_id: reportedId,
                    status: { in: ['pending', 'open', 'PENDING'] }
                },
                orderBy: { created_at: 'desc' }
            }).catch(() => null)
            : null;

        const report = existingOpenReport || await prisma.reports.create({
            data: {
                reporter_id: reporterId,
                reported_id: reportedId,
                reason: safeReason,
                details: safeDetails
            }
        });

        // Automatically block the reported user & clean up active matches/interactions
        try {
            await prisma.blocks.upsert({
                where: {
                    blocker_id_blocked_id: {
                        blocker_id: reporterId,
                        blocked_id: reportedId
                    }
                },
                create: {
                    blocker_id: reporterId,
                    blocked_id: reportedId
                },
                update: {}
            });
            await Promise.all([
                prisma.matches?.deleteMany?.({
                    where: {
                        OR: [
                            { user_a_id: reporterId, user_b_id: reportedId },
                            { user_a_id: reportedId, user_b_id: reporterId }
                        ]
                    }
                }).catch(() => {}),
                prisma.interactions?.deleteMany?.({
                    where: {
                        OR: [
                            { from_user_id: reporterId, to_user_id: reportedId },
                            { from_user_id: reportedId, to_user_id: reporterId }
                        ]
                    }
                }).catch(() => {})
            ]);
            try {
                const { matchCache } = require('./matches');
                matchCache.deletePrefix(`${reporterId}_`);
                matchCache.deletePrefix(`${reportedId}_`);
            } catch (_) {}
        } catch (_) {}

        // Auto-quarantine repeat offenders reported by >= 3 distinct users in 30 days
        const autoQuarantined = await checkAndApplyAutoQuarantine(reportedId);

        // Notify Admins only (never broadcast to all user sockets)
        try {
            const io = getIO();
            io.to('admins').emit('admin:newReport', {
                id: report.id,
                reason,
                reporterId,
                autoQuarantined,
                created_at: new Date()
            });
            if (autoQuarantined) {
                io.to('admins').emit('admin:urgentAbuseAlert', {
                    reportedId,
                    reason,
                    action: 'AUTO_QUARANTINED',
                    created_at: new Date()
                });
            }
        } catch (e) { /* ignore if socket not ready */ }

        trackGrowthEvent('user_reported', { userId: reporterId, metadata: { reason } }).catch(() => {});
        trackGrowthEvent('user_blocked', { userId: reporterId }).catch(() => {});

        res.status(201).json({
            message: "Report submitted successfully",
            reportId: report.id,
            autoQuarantined
        });

    } catch (error) {
        console.error("Error submitting report:", error);
        res.status(500).json({ error: "Internal Server Error" });
    }
});

// GET /reports - Admin View (requires admin access)
router.get('/', authenticateToken, adminAuth, async (req: any, res) => {
    try {
        const reports = await prisma.reports.findMany({
            orderBy: { created_at: 'desc' },
            take: 50,
            include: {
                users_reports_reporter_idTousers: { select: { full_name: true } },
                users_reports_reported_idTousers: { select: { full_name: true } }
            }
        });

        const formattedReports = reports.map(r => ({
            id: r.id,
            reason: r.reason,
            details: r.details,
            created_at: r.created_at,
            reporter_name: r.users_reports_reporter_idTousers?.full_name || 'Unknown User',
            target_name: r.users_reports_reported_idTousers?.full_name || 'Deleted User',
            target_id: r.reported_id
        }));

        res.json(formattedReports);
    } catch (e) {
        console.error("Fetch Reports Error", e);
        res.status(500).json({ error: "Failed to fetch reports" });
    }
});

export default router;
